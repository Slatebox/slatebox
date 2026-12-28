// A step's own picture on a phone: the frame may cut its edge off, and it is lit all the same. A note with words that is cut
// stays dimmed, so no sentence ends at the side of the screen in full light.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { litOnScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { STYLES, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'

const PHONE = { w: 390, h: 844 }
const PICTURE = 'https://app.example.com/files/bridge.jpg'
const note = (id, xPos, yPos, width, height, more = {}) => ({ options: { id, xPos, yPos, width, height, shape: 'rectangle', backgroundColor: '#ffffff', text: '', ...more }, relationships: { associations: [] } })

test('in every style, the picture of a step is lit on a phone also where the frame cuts its edge off', () => {
  const words = ['The old bridge', 'The mill', 'The harbor wall', 'Boats at rest', 'Lunch at noon', 'Home by six', 'A long walk']
  const nodes = words.map((text, i) => note(`n${i}`, 100 + (i % 3) * 340, 100 + Math.floor(i / 3) * 230, 260, 150, { text, fontSize: 18 }))
  let seen = 0
  for (const id of Object.keys(STYLES)) {
    const image = { query: 'bridge', prompt: '', why: 'pictures the bridge', url: PICTURE, source: 'search', credit: 'The White Bridge' }
    const direction = { style: { id }, title: 'Harbor day', steps: [{ layout: 'overview', nodeIds: nodes.map((n) => n.options.id), caption: 'The whole day.' }, { layout: 'split', nodeIds: ['n0'], kicker: 'First', caption: 'It has stood here a long time.', headline: 'The old bridge', image }] }
    const { slate, deck } = wearStyle(JSON.stringify({ options: { id: 's' }, nodes }), id, { direction })
    const all = (typeof slate === 'string' ? JSON.parse(slate) : slate).nodes, { boxes } = slateNoteBoxes(all)
    const pictures = all.filter((n) => n.options.image === PICTURE).map((n) => String(n.options.id))
    for (const step of deck.steps) for (const own of pictures.filter((one) => step.own.includes(one) && step.lit.includes(one))) {
      seen += 1
      const now = litOnScreen(step, PHONE, boxes, { inset: 48 })
      assert.ok(now.lit.map(String).includes(own), `${id}: the picture is lit`)
      assert.ok(!(now.cut || []).includes(own), `${id}: and is not told as cut`)
      assert.equal(litOnScreen(step, { w: 1440, h: 900 }, boxes), step, 'a wide screen as before')
    }
  }
  assert.ok(seen >= Object.keys(STYLES).length, `${seen} pictures`)
})

test('only a picture of the step itself, with no words, and of which at least half is on the screen', () => {
  // the frame holds x 0 to 400 across the phone
  const frame = { x: 0, y: 0, width: 400, height: 500 }
  const lit = (over, more = {}, own = ['picture']) => {
    const nodes = [note('words', 40, 320, 300, 80, { text: 'The old bridge', fontSize: 24 }), note('picture', 400 - 300 + over, 20, 300, 260, { image: PICTURE, ...more })]
    const step = { box: frame, camera: { fill: 1 }, nodeIds: ['words'], lit: ['words', 'picture'], own, phone: { box: frame, fill: 1 } }
    return litOnScreen(step, PHONE, slateNoteBoxes(nodes).boxes).lit
  }
  assert.deepEqual(lit(0), ['words', 'picture'], 'whole on the screen')
  assert.deepEqual(lit(60), ['words', 'picture'], 'its edge is cut off')
  assert.deepEqual(lit(260), ['words'], 'most of it is off the screen')
  assert.deepEqual(lit(60, { text: 'A long caption', fontSize: 20 }), ['words'], 'words on it would be cut')
  assert.deepEqual(lit(60, { image: null }), ['words'], 'no picture')
  assert.deepEqual(lit(60, {}, []), ['words'], 'a picture of the slate\'s own, not of this step')
})
