// The agent's small icon notes beside a category note (api/common/ai.js, "extra nouns"): one is made only for an icon
// whose path really draws something. A search that found nothing gave an empty list or a lone move, and the note was
// made anyway: a 90 x 90 note with no icon, only the word "Node", stored as vectorPath 'M0,0' (slate 55d34d54ef on
// TEST holds six, and four older ones stored 'MNaN,NaN'). The paths are read with the engine's own utils.
//   node --import ./scripts/one-engine.mjs --test scripts/icon-notes-draw.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

const loaded = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs')).href)
const engine = loaded.Slatebox ? loaded : loaded.default
const { utils } = engine.Slatebox
meteor.mock('slateboxjs', { Slatebox: {
  ...engine.Slatebox,
  utils,
  node: class { constructor(options) { this.options = options; this.relationships = { addAssociation: () => {} } } },
} })
meteor.mock('imports/api/common/utils', { default: { pause: async () => {} } })
const { createAIConversationNode } = await import('../web/app/imports/api/common/ai.js')
const { drawsSomething } = await import('../web/app/imports/ui/components/node/pathAtOrigin.js')

const ICON = 'M20,10 C40,0 60,0 80,10 L90,60 C70,90 30,90 10,60 Z M40,40 L60,40 L50,60 Z'
const CATEGORY = 'M0,0 L300,0 L300,120 L0,120 Z'

async function made(nouns, context = {}) {
  const notes = []
  const slate = {
    options: { viewPort: { left: 0, top: 0 } },
    nodes: { allNodes: notes, add: (note) => notes.push(note), one: (id) => notes.find((note) => note.options.id === id) },
    collab: { exe: () => {} },
  }
  await createAIConversationNode({ id: 'category_cat002', description: 'Water', isCategory: true, nouns, parentCategoryIds: [], groupId: 'g', xPos: 2000, yPos: 790 },
    { palette: ['#88b04b'], templateCategories: {}, ...context }, slate, '#333', 'main', true, [], 'me')
  return Object.assign(notes.filter((note) => note.options.iconFor), { heading: notes.find((note) => note.options.id === 'category_cat002') })
}
const segments = (path) => (String(path).match(/[MLHVCSQTAZ]/gi) || []).length
const drawn = (path) => {
  const box = utils.getBBox({ path })
  return !/nan/i.test(path) && [box.width, box.height].every(Number.isFinite) && (box.width > 0 || box.height > 0) && /[LHVCSQTAZ]/i.test(path.replace(/^[Mm][^A-Za-z]*/, ''))
}

test('an icon that was found: its note is made, and its stored path draws it', async () => {
  const icons = await made([CATEGORY, [ICON]])
  assert.equal(icons.length, 1)
  assert.ok(drawn(icons[0].options.vectorPath), icons[0].options.vectorPath)
})

test('an icon search that found nothing: no note, so no note named "Node" without a drawing', async () => {
  for (const nothing of [[], [''], ['M0,0'], ['M10,10'], 'M0 0', undefined]) {
    const icons = await made([CATEGORY, nothing])
    assert.deepEqual(icons.map((note) => note.options.vectorPath), [], JSON.stringify(nothing))
  }
})

test('every icon note made draws something (the path read, not its presence)', async () => {
  const icons = await made([CATEGORY, [ICON], [], ['M5,5'], [ICON]])
  assert.equal(icons.length, 2)
  for (const note of icons) assert.ok(drawn(note.options.vectorPath), note.options.vectorPath)
})

test('drawsSomething reads the path', () => {
  for (const path of ['M0,0', 'MNaN,NaN', 'M10,10', '', 'M0,0Z', 'M0,0 L0,0', null]) assert.equal(drawsSomething(path), false, String(path))
  for (const path of [ICON, 'M0,0L10,0', 'm0 0h10v10h-10z']) assert.equal(drawsSomething(path), true, path)
})

// The heading note itself: on a slate without default shapes its own outline is the icon search's answer. One that found
// nothing left the heading with an outline of nothing ('M0,0'): live draws it as its words alone, on no note.
test('a heading whose icon was found keeps the icon as its outline', async () => {
  const { heading } = await made([[ICON]])
  assert.ok(drawn(heading.options.vectorPath), heading.options.vectorPath)
  assert.equal(segments(heading.options.vectorPath), segments(utils._transformPath(ICON, 'T0,0')))
})

test('a heading whose icon search found nothing: the slate\'s default shape, else a plain rounded box', async () => {
  const star = (await import('../web/app/imports/ui/components/node/defaultShapes.js')).default.find((shape) => shape.key === 'star').path
  const rounded = (await import('../web/app/imports/ui/components/node/defaultShapes.js')).default.find((shape) => shape.key === 'roundedRect').path
  for (const nothing of [[], [''], ['M0,0'], 'M10,10']) {
    const plain = (await made([nothing])).heading.options
    assert.ok(drawn(plain.vectorPath), `${JSON.stringify(nothing)}: ${plain.vectorPath}`)
    assert.equal(segments(plain.vectorPath), segments(utils._transformPath(rounded, 'T0,0')), 'a plain rounded box')
    assert.notEqual(plain.foregroundColor, '#ffffff', 'no white words for an icon that is not there')
    const shaped = (await made([nothing], { defaultShapes: { category: 'star', note: 'rect' } })).heading.options
    assert.equal(segments(shaped.vectorPath), segments(utils._transformPath(star, 'T0,0')), 'the slate\'s default shape')
  }
})
