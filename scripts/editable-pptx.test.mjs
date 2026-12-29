// Export > PowerPoint > Editable notes: any slate as a PowerPoint file people keep editing
// (web/app/server/actions/slate-editable.mjs, over imports/api/common/infographics/pptx-native.mjs). The hard
// test slate's file is opened again here and read back: every word is there, in one text each; every note is a
// shape, not a picture; every line and arrowhead is a drawn path; every photo is embedded and never stretched.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/editable-pptx.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { editablePptxOf, slatesEditablePowerPoint } from '../web/app/server/actions/slate-editable.mjs'
import { loadSlateForFile } from '../web/app/server/actions/slate-access.mjs'
import { canvaFileOf } from '../web/app/server/actions/slate-canva.mjs'
import { slateToEditablePptx } from '../web/app/imports/api/common/infographics/pptx-native.mjs'
import { HARD_LABELS, HARD_WORDS, hardSlate, photoPng } from './editable-files/hard-slate.mjs'

const { window } = new JSDOM('')
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const xml = (bytes) => {
  const doc = new window.DOMParser().parseFromString(bytes.toString('utf8'), 'application/xml')
  assert.equal(doc.getElementsByTagName('parsererror').length, 0, 'well-formed XML')
  return doc
}
const open = (bytes) => new Map([...readZip(Buffer.from(bytes))].map(([name, read]) => [name, read()]))
const tags = (el, ns, name) => [...el.getElementsByTagNameNS(ns, name)]
const words = (shape) => tags(shape, A, 'p').map((p) => tags(p, A, 't').map((t) => t.textContent).join('')).join('\n')
const nameOf = (shape) => tags(shape, P, 'cNvPr')[0].getAttribute('name')

async function read(slate, deps = {}) {
  const { made, what } = await editablePptxOf(slate, deps)
  const files = open(made.bytes)
  const slide = xml(files.get('ppt/slides/slide1.xml'))
  return { made, what, files, slide, shapes: tags(slide, P, 'sp'), pictures: tags(slide, P, 'pic') }
}

test('every word on the slate is in the file as text, one shape per note, in the order it was typed', async () => {
  const { shapes, made, what } = await read(hardSlate())
  assert.equal(what, 'slate')
  assert.match(made.fileName, /\.pptx$/)
  const said = shapes.map(words).filter((w) => w.trim())
  assert.deepEqual([...said].sort(), [...HARD_WORDS, ...HARD_LABELS].sort())
})

test('every note is a shape with its own outline and words, never a picture of itself', async () => {
  const { shapes, pictures, slide } = await read(hardSlate())
  for (const node of hardSlate().nodes) {
    const o = node.options
    if (o.image) continue
    const shape = shapes.find((s) => words(s) === o.text)
    assert.ok(shape, o.text)
    assert.ok(tags(shape, A, 'prstGeom').length + tags(shape, A, 'custGeom').length === 1, `${o.id} has an outline`)
    assert.equal(tags(shape, A, 'blip').length, 0, `${o.id} is not a picture`)
  }
  assert.equal(pictures.length, 2, 'only the two photos are pictures')
  const named = (w) => shapes.find((s) => words(s) === w)
  assert.equal(tags(named('Bold and italic'), A, 'rPr')[0].getAttribute('b'), '1')
  assert.equal(tags(named('Bold and italic'), A, 'rPr')[0].getAttribute('i'), '1')
  assert.equal(tags(named('A gradient'), A, 'gradFill').length, 1)
  assert.equal(tags(named('A shadow'), A, 'outerShdw').length, 1)
  assert.equal(tags(named('Turned 12 degrees'), A, 'xfrm')[0].getAttribute('rot'), String(12 * 60000))
  assert.equal(tags(named('A font nobody has'), A, 'latin')[0].getAttribute('typeface'), 'Zebra Grotesk Nine')
  // the names PowerPoint's Selection pane lists are the notes' own words
  assert.equal(nameOf(named('A gradient')), 'A gradient')
  assert.equal(new Set(tags(slide, P, 'cNvPr').map((el) => el.getAttribute('id'))).size, tags(slide, P, 'cNvPr').length, 'every shape has its own id')
})

test('every line is a drawn path with its arrowheads and label', async () => {
  const { shapes } = await read(hardSlate())
  const of = (kind) => shapes.filter((s) => nameOf(s).startsWith(kind))
  const lines = of('Line ').filter((s) => !nameOf(s).startsWith('Line label'))
  assert.equal(lines.length, 6)
  assert.equal(of('Arrowhead (end)').length, 6)
  assert.equal(of('Arrowhead (start)').length, 1)
  assert.equal(of('Line label').length, HARD_LABELS.length)
  for (const line of lines) assert.equal(tags(line, A, 'custGeom').length, 1)
  const find = (name) => lines.find((s) => nameOf(s) === name)
  assert.ok(tags(find('Line Turned 12 degrees to A font nobody has'), A, 'cubicBezTo').length > 0, 'a curved line is a curve')
  assert.ok(tags(find('Line A shadow to A font nobody has'), A, 'lnTo').length >= 3, 'an elbow line keeps its corners')
  assert.equal(tags(find('Line photo to A shadow'), A, 'prstDash').length, 1, 'a dashed line stays dashed')
})

test('photos are embedded, cropped or fitted as the note shows them, never stretched; words on a photo stay text', async () => {
  const { files, pictures, shapes } = await read(hardSlate())
  const media = [...files].filter(([name]) => name.startsWith('ppt/media/'))
  assert.ok(media.length >= 1 && media.every(([, bytes]) => bytes.equals(photoPng())), 'the photo\'s own bytes')
  for (const pic of pictures) {
    const crop = tags(pic, A, 'srcRect')[0]
    const [ext] = tags(pic, A, 'ext').filter((e) => e.hasAttribute('cx'))
    const left = Number(crop?.getAttribute('l') || 0) + Number(crop?.getAttribute('r') || 0)
    const top = Number(crop?.getAttribute('t') || 0) + Number(crop?.getAttribute('b') || 0)
    const shown = (240 * (1 - left / 100000)) / (120 * (1 - top / 100000))
    assert.ok(Math.abs(shown - Number(ext.getAttribute('cx')) / Number(ext.getAttribute('cy'))) < 0.01, 'the part shown has the box\'s own proportions')
  }
  assert.ok(pictures.some((pic) => tags(pic, A, 'prstGeom')[0]?.getAttribute('prst') === 'ellipse'), 'a round note keeps a round photo')
  assert.ok(shapes.some((s) => words(s) === 'Photo with words'))
  // whole (not cover): smaller than its note, centered, the photo's own proportions
  const one = hardSlate()
  one.nodes = one.nodes.filter((n) => n.options.id === 'photo')
  one.nodes[0].options.imageFit = 'meet'
  const { pictures: [whole] } = await read(one)
  const xfrm = tags(whole, A, 'xfrm')[0]
  const at = (name, key) => Number(tags(xfrm, A, name)[0].getAttribute(key))
  assert.equal(tags(whole, A, 'srcRect').length, 0)
  assert.ok(Math.abs(at('ext', 'cx') / at('ext', 'cy') - 2) < 0.001)
  assert.equal(at('off', 'x'), 40 * 9525)
  assert.equal(at('off', 'y'), (40 + 35) * 9525)
})

test('Arabic runs right to left and each script says its language, so a missing font is swapped for one with the letters', () => {
  const { bytes } = slateToEditablePptx(hardSlate(), { frame: { x: 0, y: 0, width: 1240, height: 860 }, title: 'x', pictures: {}, lines: [], under: [] })
  const slide = xml(open(bytes).get('ppt/slides/slide1.xml'))
  const para = (start) => tags(slide, A, 'p').find((p) => tags(p, A, 't')[0]?.textContent.startsWith(start))
  assert.equal(tags(para('خطة'), A, 'pPr')[0].getAttribute('rtl'), '1')
  assert.equal(tags(para('خطة'), A, 'rPr')[0].getAttribute('lang'), 'ar-SA')
  assert.equal(tags(para('来週'), A, 'rPr')[0].getAttribute('lang'), 'ja-JP')
  assert.equal(tags(para('来週'), A, 'pPr')[0].getAttribute('rtl'), null)
  assert.equal(tags(para('Two'), A, 'rPr')[0].getAttribute('lang'), 'en-US')
})

test('the action: the person\'s own click on any slate they can open, its warnings with the download address; never an agent\'s', async () => {
  const action = slatesEditablePowerPoint
  assert.deepEqual(action.principals, ['person'])
  assert.ok(action.mounts.ddp && !action.mounts.http, 'a click in Slatebox, not an API call')
  assert.ok(!action.tool, 'no MCP tool list changes')
  assert.equal(action.load, loadSlateForFile, 'whoever can read the slate, as for every other file')
  const kept = []
  const deps = { appOrigin: () => 'https://slates.example', exportFiles: { room: async () => {}, put: async (file) => { kept.push(file); return { ticket: 'tick', expiresAt: 5 } } } }
  const out = await action.handler({ kind: 'person', userId: 'owner' }, { shareId: 'HardSlate' }, { deps, resource: hardSlate() })
  assert.equal(out.format, 'pptx')
  assert.equal(out.size, kept[0].bytes.length)
  assert.match(out.url, /^https:\/\/slates\.example\/.*tick/)
  assert.ok(Array.isArray(out.warnings))
  await assert.rejects(action.handler({ kind: 'person', userId: 'owner' }, {}, { deps, resource: { ...hardSlate(), nodes: [] } }), (e) => e.status === 422)
})

test('a note a board still hides is not in the file, nor in Google Slides made of it, and that is said', async () => {
  const slate = (laneId) => {
    const one = hardSlate(), note = one.nodes[0]
    one.nodes = [note, { ...note, options: { ...note.options, id: 'answer', text: 'Forty-two', yPos: 9000 }, relationships: { associations: [] } }]
    one.creative = { revision: 1, model: { version: 1, kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
      quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
      behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } } } }
    return one
  }
  const said = (made) => made.warnings.filter((w) => /stays? hidden/.test(w))
  const waiting = await read(slate('tray')), answered = await read(slate('yes'))
  assert.deepEqual([waiting.shapes.some((s) => words(s) === 'Forty-two'), said(waiting.made)], [false, ['1 note stays hidden until its board is answered.']])
  assert.ok(waiting.made.height < 9000, 'and no empty place says where it is')
  assert.deepEqual([answered.shapes.some((s) => words(s) === 'Forty-two'), said(answered.made)], [true, []])
})

test('words a drawing took the place of are nowhere in the file: not in a name, a line\'s name or a warning', async () => {
  const slate = (art) => {
    const one = hardSlate(), [from, to] = one.nodes
    from.relationships = { associations: [{ id: 'to-art', parentId: from.options.id, childId: 'drawn', showChildArrow: true, lineColor: '#475569', lineWidth: 3 }] }
    one.nodes = [from, { ...to, options: { ...to.options, id: 'drawn', text: `wombat words ${'and more of them '.repeat(19000)}`, xPos: 1200, yPos: 0, image: undefined, ...(art ? { svgContent: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0H10V10H0Z" fill="#f59e0b"/></svg>', artwork: { version: 1 } } : {}) }, relationships: { associations: [] } }]
    return one
  }
  const plain = await read(slate(false)), drawn = await read(slate(true))
  const holds = ({ files, made }) => [[...files].filter(([, bytes]) => /wombat/i.test(bytes.toString('utf8'))).map(([name]) => name), made.warnings.filter((w) => /wombat|letters/i.test(w)).length]
  assert.ok(holds(plain)[0].includes('ppt/slides/slide1.xml') && holds(plain)[1] > 0, 'as a note\'s words they are found')
  assert.deepEqual(holds(drawn), [[], 0])
  const names = [...drawn.shapes, ...drawn.pictures, ...tags(drawn.slide, P, 'grpSp')].map(nameOf)
  assert.ok(names.includes('Drawing'), names.join(' | '))
  assert.ok(names.some((name) => /^Line .* to Drawing$/.test(name)), names.join(' | '))
})

test('Canva gets the same file', async () => {
  const slate = hardSlate()
  const canva = await canvaFileOf({ userId: 'owner' }, { latestPresentation: async () => null }, slate, 'design', Date.now() + 30000)
  const own = await editablePptxOf(slate, {})
  const slide = (made) => open(made.bytes).get('ppt/slides/slide1.xml').toString('utf8')
  assert.equal(slide(canva.made), slide(own.made))
})
