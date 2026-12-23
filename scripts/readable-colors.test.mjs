// Colors as every canvas reads them (imports/api/common/readable-color.mjs): in a save (common/plain-stored.mjs through
// slate-save-core.mjs) and in a plan (common/apply-readable.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { readableColor, withReadableColors } from '../web/app/imports/api/common/readable-color.mjs'
import { applyReadable } from '../web/app/server/common/apply-readable.mjs'
import { stickyApply } from '../web/app/imports/api/common/sticky-plan.mjs'
import { plainDeck } from '../web/app/server/common/plain-stored.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { memoryMongo } from './memory-mongo.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')

// [as written, as every canvas reads it]
const WRITTEN = [
  ['rgb(10 20 30)', '#0a141e'],
  ['rgb(10, 20, 30, 0.5)', 'rgba(10,20,30,0.5)'],
  ['rgb(10 20 30 / 50%)', 'rgba(10,20,30,0.5)'],
  ['rgb(10 20 30 / .25)', 'rgba(10,20,30,0.25)'],
  ['rgb(10 20 30 / 1)', '#0a141e'],
  ['rgb(1,2,3', '#010203'],
  ['rgb(-1, 2, 3)', '#000203'],
  ['rgb(10%, 20%, 30%)', '#1a334d'],
  ['rgb(100% 0% 50%)', '#ff0080'],
  ['rgb(10.4, 20.5, 30.6)', '#0a151f'],
  ['rgb(-5, 20, 300.5)', '#0014ff'],
  ['rgb(1e1 20 none)', '#0a1400'],
  ['rgb(10 20 30 / 0.0000001)', 'rgba(10,20,30,0)'],
  ['rgb(10, 20, 30, 0)', 'rgba(10,20,30,0)'],
  ['rgb(10 20 30)-#ffffff', '#0a141e-#ffffff'],
  ['90-rgb(1, 2, 3)-rgb(10%, 20%, 30%)', '90-rgb(1, 2, 3)-#1a334d'],
  ['#fff-rgb(1, 2, 3, .5)', '#fff-rgba(1,2,3,0.5)'],
  ['rgb(1 2 3 / 50%', 'rgba(1,2,3,0.5)'],
]
const KEPT = ['#fff', '#0a141e', '#0a141e80', 'red', 'transparent', 'none', 'currentColor', 'rgb(10,20,30)', 'rgb(10, 20, 30)', 'rgb( 10 , 20 , 30 )', 'rgb(300, 2, 3)',
  'rgba(10, 20, 30, 0.5)', 'rgba(10 20 30 / 50%)', 'RGB(10 20 30)', 'hsl(120deg 50% 50% / 30%)', 'oklch(60% .1 20)', 'rgb(1,2,3)-rgb(200,100,50)', '90-#fff-#000', 'rgba(1,2,3,.5)-#000',
  'linear-gradient(90deg, rgb(10 20 30), rgb(10% 20% 30%))', 'drop-shadow(1px 2px 3px rgb(0 0 0 / 30%))', '0 0 4px rgb(0 0 0 / 30%)', 'var(--x)', '']
const NONE = ['rgb(banana)', 'rgb(10,20)', 'rgb(10 20)', 'rgb(1,2,3,4,5)', 'rgb(1 2 3 / 4 / 5)', 'rgb(10%, 20, 30)', 'rgb()', 'rgb(10 20 30) 4px', 'rgb(1,,3)', '90-#ffffff-rgb(banana)', '#fff-rgb(1,2,3']

// What a canvas takes: rgb() of three whole numbers with commas, or a value it hands to the browser.
const reads = (color) => !color.startsWith('rgb(') || /^rgb\(\d+,\d+,\d+\)$/.test(color.replace(/\s/g, ''))
/** Every string in a value that starts as rgb() does, or holds one after a dash, and that no canvas reads. */
const unread = (value) => (typeof value === 'string' ? value.split('-').filter((part) => !reads(part)) : value && typeof value === 'object' ? Object.values(value).flatMap(unread) : [])

test('a color is written the way every canvas reads it, and one that is read already stays as it is', () => {
  for (const [written, read] of WRITTEN) {
    assert.equal(readableColor(written), read, written)
    assert.deepEqual(unread(read), [], read)
    assert.equal(readableColor(read), read)
  }
  for (const value of KEPT) assert.equal(readableColor(value), value)
  for (const value of NONE) assert.equal(readableColor(value), null, value)
})

test('a long value is read in one pass', () => {
  for (const value of [`rgb(${' '.repeat(1e6)}`, `rgb(1-${'rgb('.repeat(900)}`, `rgb(${'1'.repeat(1e6)})`, 'rgb('.repeat(3e5), `rgb(${'1 '.repeat(1900)})`, `rgb(1,2,${'9'.repeat(3900)}.`]) {
    const from = performance.now()
    assert.equal(readableColor(value), null)
    assert.ok(performance.now() - from < 200, `${value.slice(0, 8)} ${value.length}`)
  }
})

// Every place a slate keeps a color, each holding `color`.
const colored = (color, pair = `${color}-#ffffff`) => ({
  nodes: [
    {
      options: {
        id: 'a', text: `Words: ${color}`, xPos: 1, yPos: 2, width: 100, height: 50,
        backgroundColor: color, foregroundColor: color, fontColor: color, borderColor: color, lineColor: color, shadowColor: color,
        fillGradient: { type: 'linear', angle: 90, stops: [{ offset: 0, color }, { offset: 1, color: '#ffffff' }] },
        glow: { color, size: 8 }, ink: { color, width: 2 }, textLines: [null, { color, fontSize: 12 }], textStyles: { 0: { color } }, fill: color, stroke: color,
      },
      relationships: { associations: [{ id: 'l', childId: 'b', lineColor: color, label: `Words: ${color}` }] },
    },
    { options: { id: 'b', text: 'B', xPos: 300, yPos: 2, width: 100, height: 50 }, relationships: { associations: [] } },
  ],
  settings: {
    'options.defaultLineColor': color,
    'options.containerStyle': { backgroundColor: color, backgroundGradientColors: [color, '#ffffff'], backgroundGradientStops: [{ color, offset: 0 }], backgroundGlows: [{ color, x: 0.5 }] },
    'options.style': { id: 'paper', overrides: { bg: color, palette: [color, pair], background: { gradient: { colors: [color, '#ffffff'], stops: [{ color, offset: 0 }], glows: [{ color }] } } } },
  },
})
const words = (nodes) => [nodes[0].options.text, nodes[0].relationships.associations[0].label]
const person = { kind: 'person', userId: 'owner' }
const store = () => {
  const slates = memoryMongo()
  let at = 1000
  return { slates, core: createSlateSaveCore({ slates, events: memoryMongo(), now: () => at++ }) }
}
const START = { _id: 's1', shareId: 'share1', userId: 'owner', nodes: [], options: { id: 's1', name: 'Plan' } }

test('a save and a new slate store every color so, with its words as they were', async () => {
  for (const [written, read] of WRITTEN.slice(0, 12)) {
    const { slates, core } = store()
    // (a pair of colors is one only with its brackets closed)
    const pair = written.endsWith(')') ? undefined : '#111111-#ffffff'
    const given = colored(written, pair), want = colored(read, pair)
    await core.create({ row: structuredClone(START), actor: person, source: 'create' })
    await core.save({ slateId: 's1', actor: person, source: 'save', build: () => ({ set: { nodes: given.nodes, ...given.settings } }) })
    const saved = await slates.findOne({ _id: 's1' })
    assert.deepEqual(words(saved.nodes), words(given.nodes))
    want.nodes[0].options.text = given.nodes[0].options.text
    want.nodes[0].relationships.associations[0].label = given.nodes[0].relationships.associations[0].label
    assert.deepEqual(saved.nodes, want.nodes, written)
    for (const [path, value] of Object.entries(want.settings)) assert.deepEqual(saved.options[path.slice('options.'.length)], value, `${path} ${written}`)
    const again = await core.save({ slateId: 's1', actor: person, source: 'save', build: () => ({ set: { nodes: given.nodes, ...given.settings } }) })
    assert.equal(again.saved, false, 'a page that saves its own writing of it again changes nothing')
    const options = Object.fromEntries(Object.entries(given.settings).map(([path, value]) => [path.slice('options.'.length), value]))
    await core.create({ row: { ...START, _id: 's2', shareId: 'share2', nodes: given.nodes, options: { id: 's2', name: 'Copy', ...options } }, actor: person, source: 'create' })
    const made = await slates.findOne({ _id: 's2' })
    assert.deepEqual([made.nodes, made.options.containerStyle, made.options.style], [saved.nodes, saved.options.containerStyle, saved.options.style])
  }
})

test('a save answers the same for such a color as for one that was read already', async () => {
  const answers = []
  for (const color of ['rgb(10 20 30)', '#0a141e']) {
    const { core } = store()
    const { nodes, settings } = colored(color)
    const made = await core.create({ row: { ...structuredClone(START), nodes }, actor: person, source: 'create' })
    const checked = await core.check({ current: made.slate, set: settings, expectedRevision: 1 })
    const saved = await core.save({ slateId: 's1', actor: person, source: 'save', build: () => ({ set: settings }) })
    for (const answer of [made, checked, saved]) assert.equal(answer.refused ?? null, null)
    const { slate: _made, ...first } = made
    const { slate: _saved, ...second } = saved
    answers.push([first, checked, second])
  }
  assert.deepEqual(answers[0], answers[1])
})

test('a color that is none is stored as a bad color always was', async () => {
  for (const color of NONE) {
    const { slates, core } = store()
    const { nodes, settings } = colored(color)
    await core.create({ row: { ...structuredClone(START), nodes }, actor: person, source: 'create' })
    await core.save({ slateId: 's1', actor: person, source: 'save', build: () => ({ set: settings }) })
    const { nodes: [{ options, relationships }], options: slate } = await slates.findOne({ _id: 's1' })
    assert.deepEqual([options.backgroundColor, options.fill, options.borderColor, options.stroke, options.glow.color, relationships.associations[0].lineColor, slate.defaultLineColor, slate.containerStyle.backgroundColor],
      ['#ffffff', '#ffffff', '#333333', '#333333', '#333333', '#333333', '#333333', '#ffffff'], color)
  }
})

test('a published deck and its copy of the slate hold colors every canvas reads', () => {
  const { nodes } = colored('rgb(10 20 30)')
  const deck = plainDeck({ _id: 'd', slateJSON: JSON.stringify({ nodes, options: { containerStyle: { backgroundColor: 'rgb(10%, 20%, 30%)' } } }), steps: [{ backgroundColor: 'rgb(10 20 30 / 50%)' }] })
  const slate = JSON.parse(deck.slateJSON)
  assert.deepEqual([slate.nodes[0].options.borderColor, slate.options.containerStyle.backgroundColor, deck.steps[0].backgroundColor], ['#0a141e', '#1a334d', 'rgba(10,20,30,0.5)'])
})

const plan = (color) => ({
  message: `Words: ${color}`,
  operations: [
    { kind: 'add_nodes', count: 1, ids: ['n'], shape: 'rectangle', text: `Words: ${color}`, x: 0, y: 0, width: 100, height: 60, style: { backgroundColor: color, borderColor: color, foregroundColor: color, textLines: [{ color }] } },
    { kind: 'update_nodes', target: { ids: ['a'] }, changes: { backgroundColor: color, fillGradient: { type: 'linear', angle: 0, stops: [{ color, offset: 0 }, { color: '#ffffff', offset: 1 }] } } },
    { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b'] }, style: { lineColor: color } },
    { kind: 'update_slate', changes: { background: { color, gradient: { type: 'linear', colors: [color, '#ffffff'] } }, defaultLineColor: color } },
  ],
})
const board = () => ({ options: { id: 's1', name: 'Plan', containerStyle: {} }, nodes: colored('#112233').nodes.map((note) => ({ ...note, relationships: { associations: [] } })) })
const drawn = (apply, color) => {
  let made = 0
  const { slate, materializedPlan } = apply(board(), plan(color), { userMessage: 'Set the background color of the slate', idFactory: () => `id-${made++}` })
  return { nodes: slate.nodes, options: slate.options, operations: materializedPlan.operations }
}

test('a plan and what open pages draw of it hold colors every canvas reads, and draw as the same plan with them written so', () => {
  const apply = applyReadable(applyPlanToJSON)
  for (const [written, read] of WRITTEN.slice(0, 12)) {
    const given = plan(written)
    const got = drawn(apply, written)
    assert.equal(got.nodes.length, 3)
    assert.deepEqual(unread(got), [], written)
    assert.match(JSON.stringify(got), new RegExp(`Words: ${written.replace(/[()./%]/g, '\\$&')}`), 'its words stay')
    const same = drawn(apply, read)
    assert.deepEqual(JSON.parse(JSON.stringify(got).replaceAll(`Words: ${written}`, '')), JSON.parse(JSON.stringify(same).replaceAll(`Words: ${read}`, '')))
    assert.deepEqual(given, plan(written), 'the plan it was given is left as it was')
  }
  for (const color of ['#112233', 'red', 'rgb(1, 2, 3)', 'rgba(1, 2, 3, 0.5)']) {
    const given = plan(color)
    assert.equal(withReadableColors(given), given)
    assert.deepEqual(drawn(apply, color), drawn(applyPlanToJSON, color))
  }
  assert.throws(() => apply(board(), plan('rgb(10, 20)'), {}), /must be a color such as #336699/)
})

test('every plan the server applies goes through it', () => {
  const mount = readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8')
  assert.match(mount, /applySlateOperationPlanToJSON: stickyApply\(applyReadable\(applyPlanToJSON\)\),/)
})

test('a sticky note in a plan gets its outline and a color every canvas reads', () => {
  const given = { message: 'x', operations: [{ kind: 'add_nodes', ids: ['s'], count: 1, text: 'One', shape: 'stickynote', width: 160, height: 150, style: { backgroundColor: 'rgb(10 20 30)' } }] }
  const { slate } = stickyApply(applyReadable(applyPlanToJSON))({ options: {}, nodes: [] }, given, { requireMatches: false })
  const { vectorPath, backgroundColor } = slate.nodes[0].options
  assert.deepEqual([vectorPath, backgroundColor], ['stickynote-curl', '#0a141e'])
})
