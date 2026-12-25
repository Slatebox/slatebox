// The note a drawing makes for a found picture (imports/api/common/ai.js), as it goes onto the slate: one with a credit stands whole
// in a plain rectangle with its words below it, and one without (Google's) keeps the outline the drawing gives its notes.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/picture-note-shape.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const utils = {
  createMultiLineText: (text) => text, getTextWidth: () => ({ width: 100, height: 20 }), getBBox: () => ({ width: 100, height: 100 }),
  _transformPath: (path) => path, whiteOrBlack: () => '#000', randomInt: () => 0,
}
const made = []
meteor.mock('slateboxjs', { Slatebox: { utils, node: class { constructor(options) { this.options = options; made.push(options) } } } })
meteor.mock('imports/api/common/utils', { default: { pause: async () => {} } })
meteor.mock('imports/ui/components/node/pathAtOrigin', { default: (path) => path })
const { createAIConversationNode } = await import('../web/app/imports/api/common/ai.js')
const { default: shapes } = await import('../web/app/imports/ui/components/node/defaultShapes.js')
const { citeWithPicture } = await import('../web/app/imports/api/common/picture-credit.mjs')

const STICKY = 'M0,0 L10,0 L10,9 L9,10 L0,10 Z', RECT = shapes.find(({ key }) => key === 'rect').path
const IMAGE = 'https://files.example/barn.jpg'
const CREDIT = citeWithPicture(null, IMAGE, { title: 'Barn', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', license: 'CC0 1.0' })
const draw = async (more) => {
  made.length = 0
  const slate = { options: { viewPort: { left: 0, top: 0 } }, nodes: { allNodes: [], add() {}, one: () => null } }
  await createAIConversationNode({ id: 'n1', description: 'A barn', nouns: [STICKY], defaultShaped: true, parentCategoryIds: [], width: 240, height: 160, ...more }, { templateCategories: {}, palette: ['#ffffff'] }, slate, '#333', 'main', false, [], 'c1')
  const { vectorPath, textYAlign } = made[0]
  return [vectorPath === RECT ? 'rectangle' : vectorPath === STICKY ? 'its outline' : vectorPath, textYAlign]
}

test('a picture with a credit is whole, its words below; Google\'s keeps today\'s shape, and so does a note without one', async () => {
  assert.deepEqual(await draw({ image: IMAGE, cite: CREDIT }), ['rectangle', 'bottom'])
  assert.deepEqual(await draw({ image: IMAGE }), ['its outline', undefined])
  assert.deepEqual(await draw({ image: 'https://example.org/other.jpg', cite: CREDIT }), ['its outline', undefined], 'another picture\'s credit')
  assert.deepEqual(await draw({}), ['its outline', undefined])
})
