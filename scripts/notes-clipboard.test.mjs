// Notes copied on one slate and pasted on another (imports/api/common/notes-clipboard.mjs): what goes on the clipboard, and
// what is taken from one. A clipboard is somebody else's data, so most of this is about what is refused.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { inkNote } from 'slateboxjs/operations'
import {
  boxOfNotes, CLIPBOARD_LIMITS, clipboardOf, movedTo, NOTES_ATTRIBUTE, packedIn, packNotes, pastedLine, readNotes, wordsOfNotes, COPIED_BY_A_LATER_ONE, NOT_READ, notReadLine,
} from '../web/app/imports/api/common/notes-clipboard.mjs'
import { closesFor } from '../web/app/imports/ui/jotai/notices.mjs'
import { CALLED_OFF, createNotesClipboard, NOT_NOW, selectedNotes, WAITING } from '../web/app/imports/ui/components/clipboard/copyLayer.mjs'
import { hideInFiles } from '../web/app/imports/ui/common/hiddenNotes.mjs'
import { citeWithPicture, pictureCreditOf } from '../web/app/imports/api/common/picture-credit.mjs'

const ORIGIN = 'https://app.example.com'
const PHOTO = `/files/2026/12/27/u_${'a'.repeat(17)}_${'b'.repeat(17)}.png`
const note = (id, more = {}) => ({ id, x: 100, y: 200, width: 200, height: 100, text: `words of ${id}`, backgroundColor: '#ffeeaa', vectorPath: 'rectangle', ...more })
const through = (given, where = { trusted: true, origin: ORIGIN }) => readNotes(packedIn(clipboardOf(packNotes(given)).html), where)
// a packet somebody wrote themselves
const crafted = (packet) => Buffer.from(JSON.stringify({ v: 1, ...packet })).toString('base64')
const one = (fields, where = { origin: ORIGIN }) => readNotes(crafted({ notes: [{ id: 'n1', x: 0, y: 0, width: 100, height: 60, text: 'a', ...fields }] }), where)

test('notes arrive with their looks, their groups and the lines between them', () => {
  const got = through({
    notes: [note('a', { groupId: 'team', borderColor: '#112233', rotate: { rotationAngle: 12 }, solidKind: 'add', solidThickness: 24, solidForm: 'ball glass' }), note('b', { x: 500, groupId: 'team', fontFamily: 'Caveat', textLines: [{ fontSize: 30 }, null] }), note('c', { y: 700 })],
    lines: [{ from: 'a', to: 'b', data: { id: 'secret-line', lineColor: '#ff0000', lineDash: 'dashed', label: 'then', showChildArrow: true } }, { from: 'a', to: 'elsewhere', data: {} }],
  })
  assert.equal(got.notes.length, 3)
  const [a, b, c] = got.notes
  assert.deepEqual([a.text, a.backgroundColor, a.borderColor, a.rotate, a.solidKind, a.solidThickness, a.solidForm], ['words of a', '#ffeeaa', '#112233', { rotationAngle: 12 }, 'add', 24, 'ball glass'])
  assert.deepEqual([b.x - a.x, b.fontFamily, b.textLines, c.y - a.y], [400, 'Caveat', [{ fontSize: 30 }, null], 500])
  assert.equal(a.groupId, b.groupId)
  assert.ok(a.groupId && !c.groupId)
  assert.deepEqual(got.lines, [{ from: a.id, to: b.id, data: { lineColor: '#ff0000', lineDash: 'dashed', label: 'then', showChildArrow: true } }])
  assert.equal(pastedLine(got), '', 'nothing stayed behind, so nothing is said')
})

test('the words keep their font: a plain note\'s own list of fonts, one in quotes; a value that is no font is left out', () => {
  const fontOf = (fontFamily, where) => one({ fontFamily }, where).notes[0].fontFamily
  for (const family of ['Arial, sans-serif', "'Press Start 2P', Courier New, monospace", '"Noto Sans JP", sans-serif', 'Caveat']) {
    assert.equal(through({ notes: [note('a', { fontFamily: family })] }).notes[0].fontFamily, family)
    assert.equal(fontOf(family), family)
  }
  for (const family of ['a;b', 'x, url(https://elsewhere.invalid/f)', '"a, b', 'Arial, ', "Arial', serif", '', 'inherit', "Arial'}"]) assert.equal(fontOf(family), undefined, family)
})

test('nothing of the slate, its people or its connections is in the packet', () => {
  const given = note('Note-9f3', { text: 'the plan', createdBy: 'user-77', createdByName: 'Dana Whitfield', votes: 4, live: { connection: 'conn-5' }, cite: { facts: [{ id: 'f1', display: '42', source: { url: 'https://private.example/report' } }] }, link: { show: true, type: 'externalSlate', data: 'share-123' }, ai: { textToImage: 'my prompt' }, security: { data: 'pii' } })
  const packet = packNotes({ notes: [given, note('talk', { isComment: true, text: 'a remark' }), note('kept back', { hidden: true })] })
  assert.equal(packet.notes.length, 1)
  assert.doesNotMatch(JSON.stringify(packet), /Note-9f3|user-77|Dana|votes|conn-5|private\.example|share-123|my prompt|pii|a remark|kept back/)
  assert.equal(packNotes({ notes: [note('talk', { isComment: true })] }), null, 'a comment alone is nothing to copy')
})

test('an email gets the words, in the order they are read', () => {
  const packet = packNotes({ notes: [note('last', { y: 600, text: 'third' }), note('right', { x: 700, y: 205, text: 'second <b>' }), note('left', { x: 0, y: 210, text: 'first\nand more' }), note('picture', { y: 900, text: '', image: PHOTO, photo: { url: PHOTO, alt: 'A red barn' } })] })
  assert.equal(wordsOfNotes(packet), 'first\nand more\nsecond <b>\nthird\nA red barn')
  const { text, html } = clipboardOf(packet)
  assert.equal(text, wordsOfNotes(packet))
  assert.ok(html.startsWith(`<div ${NOTES_ATTRIBUTE}="`))
  assert.match(html, /<p>second &lt;b&gt;<\/p>/)
  // letters of every language come back whole, also where a browser put its own frame around the HTML
  const other = clipboardOf(packNotes({ notes: [note('a', { text: 'Grüße, 日本 🎈' })] })).html
  assert.equal(readNotes(packedIn(`<html><body>\n<!--StartFragment-->${other}<!--EndFragment-->\n</body></html>`)).notes[0].text, 'Grüße, 日本 🎈')
})

test('a design goes as a whole, and a part of it alone is an ordinary note', () => {
  const page = note('p', { width: 800, height: 1000, page: { v: 1, unit: 'px', w: 800, h: 1000 }, pageName: 'Front', pageSet: 's' })
  const set = note('s', { set: { v: 1, purpose: 'party' }, look: { v: 1, name: 'Warm', tokens: { paper: '#ffffff', ink: '#111111' } } })
  const part = note('h', { pageId: 'p', partName: 'Headline', textFit: 'shrink', styleRefs: { text: 'ink' } })
  const got = through({ notes: [set, page, part] })
  assert.deepEqual([got.notes[1].pageSet, got.notes[2].pageId], [got.notes[0].id, got.notes[1].id])
  assert.deepEqual([got.notes[1].page, got.notes[0].look.tokens.ink, got.notes[2].styleRefs], [page.page, '#111111', { text: 'ink' }])
  assert.equal(through({ notes: [part] }).notes[0].pageId, undefined)
  assert.equal(readNotes(crafted({ notes: [{ id: 'n1', x: 0, y: 0, pageId: 'n9' }, { id: 'n2', x: 0, y: 0, pageId: 'n1' }] })).notes[1].pageId, undefined, 'a note that is no page holds no parts')
})

test('a drawing goes through the reader every import uses', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#c00"/></svg>'
  assert.match(through({ notes: [note('a', { svgContent: svg })] }).notes[0].svgContent, /<circle[^>]+r="4"/)
  const bad = one({ svgContent: '<svg xmlns="http://www.w3.org/2000/svg" onload="go()"><script>go()</script><a href="javascript:go()"><rect width="5" height="5" onclick="go()"/></a><image href="https://evil.example/t.png" width="5" height="5"/><foreignObject><iframe src="https://evil.example"/></foreignObject></svg>' })
  assert.doesNotMatch(JSON.stringify(bad.notes), /script|onload|onclick|javascript|evil|iframe/)
  const none = one({ svgContent: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0' })
  assert.equal(none.notes[0].svgContent, undefined)
  assert.equal(none.left.drawings, 1)
  const linked = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><image href="${ORIGIN}${PHOTO}" width="5" height="5"/><rect width="2" height="2"/></svg>`
  assert.match(through({ notes: [note('a', { svgContent: linked })] }).notes[0].svgContent, /<image/, 'copied in this browser: with its picture')
  assert.doesNotMatch(one({ svgContent: linked }).notes[0].svgContent, /href/)
  const huge = one({ svgContent: `<svg xmlns="http://www.w3.org/2000/svg">${'<rect/>'.repeat(300_000)}</svg>` })
  assert.equal(huge.left.drawings, 1)
})

test('a stroke of the pen is a stroke there too', () => {
  const { options } = inkNote({ tool: 'pen', color: '#112233', size: 4, points: [[0, 0, 0.5], [40, 30, 0.7], [90, 10, 0.4]] })
  const [got] = through({ notes: [{ ...options, id: 'ink' }] }).notes
  assert.deepEqual([got.ink, got.vectorPath], [options.ink, options.vectorPath])
})

test('a picture comes along only where the person may show it', () => {
  const show = (image, where) => one({ image, imageOrigWidth: 10, imageOrigHeight: 10 }, { origin: ORIGIN, ...where })
  assert.equal(show(PHOTO).notes[0].image, PHOTO, 'one this app stored')
  assert.equal(show(ORIGIN + PHOTO).notes[0].image, ORIGIN + PHOTO)
  const data = 'data:image/png;base64,iVBORw0KGgo='
  assert.equal(show(data).notes[0].image, data)
  for (const address of ['https://evil.example/t.png', `https://evil.example${PHOTO}`, `//evil.example${PHOTO}`, `${PHOTO}?to=evil`, '/files/../logout', '/logout', 'javascript:go()', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', `data:image/png;base64,${'A'.repeat(CLIPBOARD_LIMITS.picture)}`, 42, { url: PHOTO }]) {
    const got = show(address)
    assert.equal(got.notes[0].image, undefined, String(address).slice(0, 60))
    assert.equal(got.notes[0].imageOrigWidth, undefined)
    assert.equal(got.left.pictures, 1)
  }
  assert.equal(show('https://pictures.example/barn.jpg', { trusted: true }).notes[0].image, 'https://pictures.example/barn.jpg', 'copied in this browser: the picture the note had')
  for (const address of ['http://pictures.example/barn.jpg', 'javascript:go()', 'data:text/html;base64,PGI+']) assert.equal(show(address, { trusted: true }).notes[0].image, undefined)
  assert.equal(pastedLine(show('https://evil.example/t.png')), '1 picture could not come along.')
})

test('a found picture keeps its credit, and no other fact goes with it', () => {
  const credit = { title: 'The Lighthouse (study)', by: 'E. Hopper', source: 'The Met', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', page: 'https://met.example/1' }
  const { facts } = citeWithPicture(null, PHOTO, credit)
  const [got] = through({ notes: [note('a', { image: PHOTO, photo: { url: PHOTO, width: 10, height: 10, alt: 'A lighthouse' }, cite: { facts: [...facts, { id: 'f9', display: 'secret' }] } })] }).notes
  assert.deepEqual(got.photo, { url: PHOTO, width: 10, height: 10, alt: 'A lighthouse' })
  assert.deepEqual(got.cite, { facts })
  assert.ok(pictureCreditOf(got))
})

test('a video is read from its address again, and a link opens a page or nothing', () => {
  const video = one({ media: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', provider: 'evil', id: '"><script>', title: 'A song', poster: 'https://evil.example/p.jpg', start: 9 } }).notes[0].media
  assert.deepEqual(video, { provider: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 9, title: 'A song' })
  assert.equal(one({ media: { url: 'https://evil.example/v' } }).notes[0].media, undefined)
  assert.deepEqual(one({ link: { data: 'https://example.com/plan' } }).notes[0].link, { show: true, type: 'url', data: 'https://example.com/plan' })
  for (const data of ['javascript:go()', 'data:text/html,hi', '/api/v1/slates', 5]) assert.equal(one({ link: { data } }).notes[0].link, undefined, String(data))
})

test('only fields on the list are read, each by its kind', () => {
  const [got] = one({
    createdBy: 'someone', isComment: true, hidden: true, customRender: 'x', live: { a: 1 }, votes: 3, '__proto__x': 1, groupId: 'their-group', pageId: 'their-page',
    text: 'x'.repeat(CLIPBOARD_LIMITS.text + 5), width: -40, height: 1e12, fontSize: '900vw', opacity: 7, borderStyle: 'a;b', vectorPath: 'M0 0L5 5"/><script>', fontFamily: 'x;}body{}', backgroundColor: 'url(https://evil.example/x)',
    fillGradient: { type: 'linear', stops: [{ offset: 0, color: 'url(https://evil.example/x)' }] }, artwork: JSON.parse('{"__proto__":{"polluted":true},"constructor":{"a":1},"fit":"contain"}'),
  }).notes
  assert.deepEqual(Object.keys(got).filter((key) => ['createdBy', 'isComment', 'hidden', 'customRender', 'live', 'votes', '__proto__x', 'groupId', 'pageId', 'borderStyle', 'vectorPath', 'fontSize'].includes(key)), [])
  assert.deepEqual([got.text.length, got.width, got.height, got.opacity], [CLIPBOARD_LIMITS.text, 1, 100_000, 1])
  assert.doesNotMatch(JSON.stringify(got), /evil|script|body\{/)
  assert.deepEqual([{}.polluted, got.artwork], [undefined, { fit: 'contain' }])
})

test('a packet that is not one, or is too much, is refused without a sound', () => {
  assert.equal(packedIn('<p>just words</p>'), null)
  assert.equal(packedIn(undefined), null)
  for (const packed of ['', '%%%', Buffer.from('not json').toString('base64'), Buffer.from('null').toString('base64'), Buffer.from('{"v":2,"notes":[]}').toString('base64'), crafted({ notes: 'many' }), crafted({ notes: [] }), crafted({ notes: [null, 5, { id: 'n1' }, { id: 'share-1', x: 0, y: 0 }] }), null, 7])
    assert.equal(readNotes(packed), null)
  const many = Array.from({ length: CLIPBOARD_LIMITS.notes + 20 }, (_, i) => ({ id: `n${i + 1}`, x: 0, y: 0 }))
  const got = readNotes(crafted({ notes: many, lines: Array.from({ length: 3000 }, () => ({ from: 'n1', to: 'n2' })) }))
  assert.deepEqual([got.notes.length, got.left.notes, got.lines.length], [CLIPBOARD_LIMITS.notes, 20, CLIPBOARD_LIMITS.lines])
  const twice = readNotes(crafted({ notes: [{ id: 'n1', x: 0, y: 0 }, { id: 'n1', x: 5, y: 5 }], lines: [{ from: 'n1', to: 'n1' }, { from: 'n1', to: 'n7' }] }))
  assert.deepEqual([twice.notes.length, twice.lines], [1, []])
  assert.equal(clipboardOf(packNotes({ notes: many.map((each) => note(each.id)) })), null, 'more than one copy holds is not copied by halves')
})

test('they arrive with the middle of them at the point', () => {
  const moved = movedTo([note('a'), note('b', { x: 500, y: 700 })], { x: 0, y: 0 })
  const box = boxOfNotes(moved)
  assert.deepEqual([box.x + box.width / 2, box.y + box.height / 2, moved[1].x - moved[0].x], [0, 0, 400])
})

test('what stayed behind is said in one sentence', () => {
  assert.equal(pastedLine({ cards: 1 }), "The card arrived as a plain note, without the board's rules.")
  assert.equal(pastedLine({ cards: 3, left: { pictures: 2, drawings: 1 } }), "Cards arrived as plain notes, without the board's rules; 2 pictures and 1 drawing could not come along.")
})

// What a board keeps back until it is answered, on a canvas as the engine marks it: at opacity 0 for whoever does not see it
// yet, faint for whoever may edit, in full once this person has answered.
function canvasWith(shown) {
  const REVEAL = 'data-workshop-reveal', marks = { answer: shown, 'answer-2': shown }
  const nodes = [note('intro'), note('answer', { text: 'Forty-two' }), note('answer-2', { text: 'Because of 42' }), note('title', { text: '42', styleRole: 'number' })].map((options) => {
    const held = Object.hasOwn(marks, options.id) && marks[options.id] !== undefined, attributes = { 'data-node-id': options.id, ...(held && { [REVEAL]: '', opacity: String(marks[options.id]) }) }
    const node = { hasAttribute: (name) => name in attributes, getAttribute: (name) => attributes[name] ?? null }
    return { id: options.id, options, svgGroup: { node }, relationships: { assocMap: new Map(options.id === 'intro' ? [['l', { id: 'l', parentId: 'intro', childId: 'answer', label: 'It is forty-two' }]] : []) } }
  })
  const marked = nodes.map(({ svgGroup }) => svgGroup.node).filter((el) => el.hasAttribute(REVEAL) && el.hasAttribute('opacity'))
  const engine = { nodes: { allNodes: nodes, one: (id) => nodes.find((each) => each.id === id) ?? null }, element: { querySelectorAll: () => marked }, getSelectedNodes: () => nodes }
  const stop = hideInFiles(engine, 'main', () => ['answer', 'answer-2'], () => (all, ids) => new Set(ids.size ? ['title'] : []))
  return { engine, stop }
}
const clipboardFrom = ({ engine, stop }) => {
  const taken = selectedNotes(engine), made = clipboardOf(packNotes(taken))
  stop()
  return { ids: taken.notes.map(({ id }) => id), kept: taken.kept, waiting: taken.waiting, text: made.text, packet: Buffer.from(packedIn(made.html), 'base64').toString('utf8') }
}

test('what a board still hides from the person who copies is in neither form of the clipboard', () => {
  // (undefined: the board has not been drawn yet, and nobody can say that they see it)
  for (const unseen of [0, undefined]) {
    const got = clipboardFrom(canvasWith(unseen))
    assert.deepEqual([got.ids, got.kept], [['intro'], 2], String(unseen))
    for (const form of [got.text, got.packet]) assert.doesNotMatch(form, /forty-two|42/i)
  }
})

test('whoever sees such a note takes it along, and hears that the board still hides it', () => {
  const faint = clipboardFrom(canvasWith(0.45))
  assert.deepEqual([faint.ids, faint.kept, faint.waiting], [['intro', 'answer', 'answer-2'], 0, 2], 'what a style wrote out of it is not in sight for an editor either')
  assert.match(faint.text, /Forty-two/)
  const answered = clipboardFrom(canvasWith(1))
  assert.deepEqual([answered.ids, answered.kept], [['intro', 'answer', 'answer-2', 'title'], 0])
})

test('the clipboard names the slate the notes are from by its id, and a word that is none is not taken', () => {
  const packet = packNotes({ notes: [note('a')], from: 'workshop-u1-r1' })
  assert.equal(packet.from, 'workshop-u1-r1')
  assert.equal(through({ notes: [note('a')], from: 'slate-1' }).from, 'slate-1')
  assert.equal(through({ notes: [note('a')] }).from, null)
  for (const from of ['', 'a b', 'x'.repeat(201), '$ne', { $ne: null }, 7, ['slate-1']]) {
    assert.ok(!('from' in packNotes({ notes: [note('a')], from })), JSON.stringify(from))
    assert.equal(readNotes(crafted({ notes: [{ id: 'n1', x: 0, y: 0 }], from })).from, null, JSON.stringify(from))
  }
  // what it says of a class itself is no more than any other word nobody asks for
  assert.deepEqual(Object.keys(readNotes(crafted({ notes: [{ id: 'n1', x: 0, y: 0 }], from: 's', classCopy: false, classCopyFrom: ['c'] }))).sort(), ['cards', 'from', 'left', 'lines', 'notes'])
})

test('a copy made by a later version says so, and one that can\'t be read says that', () => {
  const later = Buffer.from('{"v":2,"notes":[]}').toString('base64')
  assert.equal(readNotes(later), null)
  assert.equal(notReadLine(later), COPIED_BY_A_LATER_ONE)
  for (const packed of ['%%%', Buffer.from('null').toString('base64'), Buffer.from('{"v":"2"}').toString('base64'), crafted({ notes: 'many' })]) assert.equal(notReadLine(packed), NOT_READ)
})

// The page's side of a paste, on a canvas that only counts: a paste event, and what is on the canvas when the server is asked.
async function pasteOn(t, html, { arrive, slateId = 'here', answerWithin, slowAfter, meanwhile = () => {} }) {
  const page = new EventTarget(), view = new EventTarget(), element = new EventTarget(), drawn = [], told = [], shown = { action: null, hushed: 0 }
  Object.assign(view, { setTimeout, clearTimeout, location: { origin: ORIGIN } })
  Object.assign(page, { defaultView: view, getSelection: () => null })
  element.ownerDocument = page
  const engine = { element, nodes: { allNodes: [] }, canvas: { viewbox: () => ({ x: 0, y: 0, width: 1000, height: 800 }) }, addCopies: (notes) => { drawn.push(...notes); return notes.map((options) => ({ options, ready: true })) } }
  const layer = createNotesClipboard({ engine, may: () => ({ copy: true, paste: true }), slateId, say: (words, _, action = null) => { told.push(words); shown.action = action }, hush: () => { shown.hushed += 1 }, answerWithin, slowAfter, arrive: (from) => arrive(from, drawn) })
  t.after(() => layer.stop())
  const event = Object.assign(new Event('paste', { cancelable: true }), { clipboardData: { getData: (type) => (type === 'text/html' ? html : '') } })
  page.dispatchEvent(event)
  setTimeout(() => meanwhile({ layer, shown }), 30)
  await new Promise((done) => { setTimeout(done, 90) })
  return { drawn, told, taken: event.defaultPrevented, ...shown }
}

test('the server hears where notes are from before one of them is drawn, and without its answer none is', async (t) => {
  const html = (from) => clipboardOf(packNotes({ notes: [note('a'), note('b')], from })).html
  const heard = []
  const arrive = async (from, drawn) => { heard.push([from, drawn.length]); await new Promise((done) => { setTimeout(done, 5) }); heard.push(['answered', drawn.length]) }
  assert.equal((await pasteOn(t, html('there'), { arrive })).drawn.length, 2)
  assert.deepEqual(heard, [['there', 0], ['answered', 0]])
  heard.length = 0
  // the same slate in another tab, and a clipboard that names none: nobody is asked
  for (const from of ['here', null]) assert.equal((await pasteOn(t, html(from), { arrive })).drawn.length, 2)
  assert.deepEqual(heard, [])
  const { warn } = console
  console.warn = () => {}
  t.after(() => { console.warn = warn })
  for (const [never, answerWithin] of [[async () => { throw new Error('away') }, 1000], [() => new Promise(() => {}), 10]]) {
    const got = await pasteOn(t, html('there'), { arrive: never, answerWithin })
    assert.deepEqual([got.drawn.length, got.told, got.taken], [0, [NOT_NOW], true])
  }
})

test('a paste that waits says so and can be called off, and none is drawn on a page that was left', async (t) => {
  const { html } = clipboardOf(packNotes({ notes: [note('a')], from: 'there' })), after = (ms) => () => new Promise((done) => { setTimeout(done, ms) })
  // soon answered: not a word. Later: said, and gone when they are there
  assert.deepEqual((await pasteOn(t, html, { arrive: after(1), slowAfter: 25 })).told, [])
  const slow = await pasteOn(t, html, { arrive: after(40), slowAfter: 5 })
  assert.deepEqual([slow.told, slow.action.label, slow.hushed, slow.drawn.length], [[WAITING], 'Cancel', 1, 1])
  const off = await pasteOn(t, html, { arrive: after(50), slowAfter: 5, meanwhile: ({ shown }) => shown.action.run() })
  assert.deepEqual([off.told, off.drawn.length], [[WAITING, CALLED_OFF], 0])
  const left = await pasteOn(t, html, { arrive: after(50), slowAfter: 5, meanwhile: ({ layer }) => layer.stop() })
  // its words go with the page they were said on
  assert.deepEqual([left.told, left.drawn.length, left.hushed], [[WAITING], 0, 1])
  // the app's own bar: a click beside it, Escape or time does not close words that hold
  const [bar, says] = ['client/main.jsx', 'imports/ui/components/clipboard/NotesClipboard.jsx'].map((file) => readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8'))
  // Restated (2026-12-29): `holds` is for somebody's words alone, and what closes a notice is asked in one place (ui/jotai/notices.mjs)
  assert.match(says, /action && \{ action, waits: true, about: 'paste' \}/)
  assert.match(bar, /if \(closesFor\(message, reason, document\.hasFocus\(\)\)\) handleClose\(\)/)
  assert.match(bar, /: message\.waits \? null :/)
  assert.deepEqual([undefined, 'clickaway', 'escapeKeyDown', 'timeout'].map((reason) => closesFor({ waits: true }, reason, true)), [true, false, false, false])
})

test('what the server refused is said as that, and only a server out of reach is one', async (t) => {
  const { html } = clipboardOf(packNotes({ notes: [note('a')], from: 'there' })), { warn } = console
  console.warn = () => {}
  t.after(() => { console.warn = warn })
  const refused = (error, reason) => async () => { throw Object.assign(new Error(reason), { error, reason }) }
  for (const [arrive, words] of [
    [refused('save-denied', 'You do not have permission to change this slate.'), /^Nothing was pasted\. You do not have permission to change this slate\.$/],
    [refused('too-many-requests', 'Error, too many requests.'), /Wait a minute/], [refused(404, 'Method not found'), /being updated/], [refused(500, 'Internal server error'), /went wrong in Slatebox/],
  ]) {
    const got = await pasteOn(t, html, { arrive })
    assert.match(got.told.join(), words)
    assert.doesNotMatch(got.told.join(), /can't be reached/)
    assert.equal(got.drawn.length, 0)
  }
  assert.deepEqual((await pasteOn(t, html, { arrive: async () => { throw new Error('not connected') } })).told, [NOT_NOW])
})

test('a paste that can\'t be read is told on the page', async (t) => {
  const got = await pasteOn(t, `<div data-slatebox-notes="${Buffer.from('{"v":9,"notes":[]}').toString('base64')}"></div>`, { arrive: async () => assert.fail('nothing comes') })
  assert.deepEqual([got.drawn, got.told], [[], [COPIED_BY_A_LATER_ONE]])
})
