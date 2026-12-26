// The photos people put on a slate: which are in the copy a visitor of its published talk is given, what Publish says of the
// others before it is pressed, and the place a design keeps for a photo that is not there yet.
import './meteor-stubs.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ownPhotosShown, photosDrawnLine, photosKeptBack, photosLine } from '../web/app/imports/api/common/published-photos.mjs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { withoutWaitingNotes } from '../web/app/imports/api/common/waiting-notes.mjs'
import { hideInFiles } from '../web/app/imports/ui/common/hiddenNotes.mjs'
import { cleanCopy } from '../web/app/imports/ui/components/presentations/stageCopy.mjs'
import { playerSlate, playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'

// (after the stand-ins for Meteor)
const { photosDrawn, photosNotShown } = await import('../web/app/imports/ui/components/presentations/photosNotShown.mjs')

const PHOTO = 'https://example.com/quokka.jpg'
const note = (id, more = {}) => ({ options: { id, text: '', xPos: 0, yPos: 0, width: 200, height: 80, ...more }, relationships: { associations: [] } })
// a board that hides the note "answer" until its question is answered
const board = { creative: { revision: 1, model: { kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } } } } }
const inCopy = (slate, how) => JSON.parse(playerSlate(slate, { solids: true, designs: true, ...how }).slateJSON)

test('the line: one photo, several, none', () => {
  assert.equal(photosLine(1), "1 photo on this slate isn't shown to visitors.")
  assert.equal(photosLine(2), "2 photos on this slate aren't shown to visitors.")
  assert.equal(photosLine(0), '')
  assert.deepEqual([0, 1, 2].map(photosDrawnLine), ['', 'This presentation shows your photo, because it is shown as you drew it.', 'This presentation shows your photos, because it is shown as you drew it.'])
})

test('what is counted is what the copy goes without, on any slate, today and once people\'s own photos are shown', () => {
  const pictures = [undefined, '', PHOTO, 'data:image/svg+xml,<svg/>', 'data:image/png;base64,AAAA', 'http://example.com/a.jpg', 'blob:x']
  let seed = 7, some = 0
  const any = (list) => { seed = (seed * 48271) % 2147483647; return list[seed % list.length] }
  for (let i = 0; i < 300; i += 1) {
    const nodes = ['answer', 'a', 'b', 'c', 'd'].slice(0, any([1, 3, 5])).map((id) => note(id, { image: any(pictures), ...(any([0, 0, 1]) && { styleRole: 'art' }) }))
    const slate = { options: { containerStyle: { backgroundColor: '#ffffff', backgroundImage: any([null, 'none', PHOTO]) } }, nodes, ...(any([0, 1]) && board) }
    for (const own of [false, true]) {
      const seen = withoutWaitingNotes({ nodes }, slate).nodes, copy = inCopy(slate, { ownPhotos: own })
      const lost = seen.filter(({ options }) => options.image && !options.styleRole && !copy.nodes.find((one) => one.options.id === options.id).options.image)
      const count = photosKeptBack(seen, slate.options.containerStyle, { own })
      assert.equal(count, lost.length + (slate.options.containerStyle.backgroundImage === PHOTO ? 1 : 0), JSON.stringify(slate))
      some += count > 0
    }
  }
  assert.ok(some > 100, `${some} with something to tell`)
})

test('a person\'s own photo is not published yet; when it is, one a board hides still is not', () => {
  const slate = { options: {}, nodes: [note('mine', { image: PHOTO }), note('answer', { image: `${PHOTO}?answer` }), note('two')], ...board }
  const [student, teacher] = [{ classroom: { student: true } }, { profile: {} }]
  assert.deepEqual([undefined, null, teacher, student].map((who) => ownPhotosShown(who)), [false, false, false, false])
  assert.deepEqual([teacher, student].map((who) => ownPhotosShown(who, true)), [true, false], 'and then not by a student\'s account')
  assert.doesNotMatch(playerSlateCopy(slate), /quokka/)
  assert.deepEqual(inCopy(slate, { ownPhotos: true }).nodes.map(({ options }) => [options.id, options.image]), [['mine', PHOTO], ['two', undefined]])
})

test('only Publish asks for them: a copy made anew for any other reason stays without', () => {
  const methods = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  assert.equal(methods.match(/playerSlate\(/g).length, 1)
  assert.match(methods, /playerSlate\(\{[^\n]*\}, \{ ownPhotos \}\)/)
  assert.deepEqual(methods.match(/ownPhotosShown\([^)]*\)/g), ['ownPhotosShown(account)'], 'whoever publishes')
  for (const file of ['methods/presentationStepSlateRead.mjs', 'migrations/slate-style-001.mjs', 'library/catalog-decks.mjs', 'library/showcase.mjs', 'library/infographic-showcase.mjs']) {
    assert.doesNotMatch(readFileSync(new URL(`../web/app/server/${file}`, import.meta.url), 'utf8'), /ownPhotos/, file)
  }
})

test('beside Publish: the open slate\'s photos, without what a board hides or draws, and nothing where the slate\'s own drawing is played', () => {
  const nodes = [note('a', { image: PHOTO }), note('b', { image: PHOTO }), note('answer', { image: PHOTO }), note('image-tray', { image: PHOTO }), note('art', { image: PHOTO, styleRole: 'art' })]
  const engine = { options: { containerStyle: {} }, nodes: { allNodes: nodes, one: (id) => nodes.find(({ options }) => options.id === id) }, isDerivedNode: ({ options }) => options.id.startsWith('image-') }
  const stop = hideInFiles(engine, 'main', () => ['answer']), direction = { steps: [] }
  try {
    for (const slate of [engine, { v2: engine }]) assert.equal(photosNotShown(slate, direction), "2 photos on this slate aren't shown to visitors.")
    assert.equal(photosDrawn(engine), 'This presentation shows your photos, because it is shown as you drew it.')
    for (const none of [undefined, null, {}]) assert.equal(photosNotShown(engine, none), '')
  } finally { stop() }
})

test('a place that waits for a photo is the note\'s own fill for a visitor: its words are in no copy, no step and no stage', () => {
  const place = note('place', { slot: 'picture', pageId: 'p', text: 'Put your photo here', backgroundColor: '#dcd3c2', textFit: 'shrink' })
  const slate = { options: {}, nodes: [note('p', { width: 400, height: 300, page: { v: 1, unit: 'px', w: 400, h: 300 } }), place, note('w', { text: 'Lost cat', pageId: 'p' })] }
  const [, shown, words] = inCopy(slate).nodes.map(({ options }) => options)
  assert.deepEqual([shown.text, shown.backgroundColor, 'slot' in shown, 'textSet' in shown, words.text], ['', '#dcd3c2', false, false, 'Lost cat'])
  assert.deepEqual(layoutOfNodes(slate.nodes).layout.nodes.map(({ description }) => description), ['', '', 'Lost cat'])
  const whole = JSON.stringify(slate), engine = { nodes: { allNodes: [], one: () => null } }, clean = cleanCopy(whole, engine)
  assert.deepEqual(JSON.parse(clean).nodes.map(({ options }) => options.text), ['', '', 'Lost cat'])
  assert.equal(cleanCopy(clean, engine), clean, 'a clean one stays as it is, so the stage is not built anew')
  // the same on a server without 3D
  assert.equal(JSON.parse(playerSlateCopy(slate, { solids: false, designs: true })).nodes[1].options.text, '')
  // where the studio is off nothing of a copy changes, and a place that has its photo keeps the words somebody wrote on it
  assert.equal(JSON.parse(playerSlateCopy(slate, { solids: true, designs: false })).nodes[1].options.text, 'Put your photo here')
  const filled = { ...slate, nodes: [slate.nodes[0], note('place', { ...place.options, image: PHOTO, text: 'Mimi' })] }
  assert.equal(inCopy(filled).nodes[1].options.text, 'Mimi')
  assert.equal(cleanCopy(JSON.stringify(filled), engine), JSON.stringify(filled))
})
