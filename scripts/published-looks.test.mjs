// What a visitor of a published talk sees is what an agent, or a person, can give a slate. Every key a plan may set on a note, a
// line or the slate itself (slateboxjs/operations NODE_KEYS, CONNECTOR_KEYS, SLATE_KEYS) is named here: a look, with a value to try, or not a look, with the reason. A key the
// engine has and this file does not is a failure: decide what a visitor sees of it, then add it to one of the two lists.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONNECTOR_KEYS, NODE_KEYS, SLATE_KEYS, applyPlanToJSON, contractLists } from 'slateboxjs/operations'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'
import { plainSetInTurns } from '../web/app/server/common/plain-stored.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z" fill="#123456"/></svg>'
const LOOKS = {
  text: 'Launch\nin March', shape: 'ellipse', x: 40, y: 60, width: 220, height: 130, rotationAngle: 12,
  backgroundColor: '#ffeecc', foregroundColor: '#112233', borderColor: '#445566', borderWidth: 3, borderOpacity: 0.5, borderStyle: 'dashed', opacity: 0.8,
  fontFamily: null, fontSize: 21, fontWeight: 700, fontStyle: 'italic', letterSpacing: 0.1, lineHeight: 1.6, textTransform: 'uppercase', numeric: 'tabular',
  textXAlign: 'left', textYAlign: 'bottom', textOffset: { x: 4, y: 24 }, textOpacity: 0.7, textLines: [{ fontSize: 40, color: '#aa0000', weight: 800 }, null],
  effect: 'dropShadow', fillGradient: { type: 'linear', angle: 45, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff', opacity: 0.5 }] },
  elevation: 'e3', shadowColor: '#551122', glow: { color: '#00ffaa', radius: 20, opacity: 0.6 },
  artwork: { svg: SVG }, role: 'title', solid: { kind: 'add', thickness: 8, base: 12, form: 'ball glass' },
  groupId: 'g1', // in 3D a group's notes stand as one, and a cylinder grouped on its card lies flat on it, for a visitor too
}
const NOT_LOOKS = {
  animation: 'the published stage has its own reveals, and never had a note\'s own motion',
  link: 'an address is not published with a talk',
  templateCategory: 'editing only', hiddenControls: 'editing only', locked: 'editing only',
  part: 'editing only', cite: 'a source is read on the slate itself',
  page: 'a design is not presented yet (its studio is off): decide it there', design: 'the same; its crop is of a person\'s own picture, which is not published',
}
const lists = typeof contractLists === 'function' ? contractLists({}) : {}
const font = lists.fonts?.[0] ?? 'Roboto'
const slateWith = (options) => ({ options: { name: 'Plan' }, nodes: [{ options: { id: 'a', text: 'A', xPos: 0, yPos: 0, width: 100, height: 60, ...options } }] })
const shown = async (options, solids = true) => JSON.parse(playerSlateCopy(await plainSetInTurns(slateWith(options)), { solids })).nodes[0].options

test('every look a plan can give a note is in the published copy, and every key of a note is decided here', async () => {
  const undecided = Object.keys(NODE_KEYS).filter((key) => !(key in LOOKS) && !(key in NOT_LOOKS))
  assert.deepEqual(undecided, [], 'new note keys: does a visitor see them? Add each to LOOKS (and to the copy, presentationDeck.mjs) or to NOT_LOOKS')
  for (const [key, given] of Object.entries(LOOKS)) {
    if (!NODE_KEYS[key]) continue // (an engine without 3D has no `solid`)
    const options = {}
    NODE_KEYS[key].store(options, key === 'fontFamily' ? font : given, { ...lists, shapes: lists.shapes ?? ['ellipse'], fonts: lists.fonts ?? [font] })
    assert.ok(Object.keys(options).length, `${key} is stored`)
    const copy = await shown(options)
    for (const [option, value] of Object.entries(options)) assert.deepEqual(copy[option], value, `${key}: ${option}`)
  }
})

test('a look has the parts that are drawn and nothing else, and one that is no such look is left out', async () => {
  const got = await shown({
    fillGradient: { type: 'radial', center: { x: 0.5, y: 0.2, by: 'Ana' }, radius: 0.7, secret: 'quokka', stops: [{ offset: 0, color: '#fff', note: 'quokka' }, { offset: 1, color: 'url(https://x.example/a.png)' }] },
    glow: { color: '#fff', radius: 4, opacity: 1, secret: 'quokka' }, textLines: [{ fontSize: 30, secret: 'quokka' }, null], madeBy: 'quokka',
  })
  assert.doesNotMatch(JSON.stringify(got), /quokka|x\.example|Ana/)
  assert.deepEqual([got.fillGradient.center, got.fillGradient.stops.length, got.glow, got.textLines], [{ x: 0.5, y: 0.2 }, 2, { color: '#fff', radius: 4, opacity: 1 }, [{ fontSize: 30 }, null]])
  for (const wrong of [null, 'red', 7, [], {}]) {
    const left = await shown({ fillGradient: wrong, textLines: wrong })
    assert.ok(!('fillGradient' in left) && !('textLines' in left), JSON.stringify(wrong))
  }
})

test('where 3D is off, and for a note without these looks, the copy is what it was', async () => {
  const looks = { fillGradient: LOOKS.fillGradient, elevation: 'e2', shadowColor: '#111111', glow: LOOKS.glow, textLines: LOOKS.textLines, numeric: 'tabular', groupId: 'g1' }
  assert.deepEqual(await shown(looks, false), await shown({}, false))
  assert.deepEqual(Object.keys(await shown({ backgroundColor: '#ffffff' })), ['id', 'text', 'xPos', 'yPos', 'width', 'height', 'backgroundColor'])
})

const LINE_LOOKS = {
  label: 'within 30 days', labelPosition: 0.3, labelFontSize: 20, lineColor: '#aa3300', lineWidth: 6, lineOpacity: 0.6, lineType: 'orthogonal',
  lineCurveType: 'quadratic', lineCurviness: 0.4, lineDash: 'dashed', showParentArrow: true, showChildArrow: false,
}
const LINE_NOT_LOOKS = Object.fromEntries(['ends', 'fromEnd', 'toEnd', 'toNote', 'fromNote', 'fromPoint', 'toPoint'].map((key) => [key, 'says where the line is tied: kept as its two notes and sourceAnchor and targetAnchor (a line that ends on no note plays the drawing: small-talk-3d.test.mjs)']))
test('every look a plan can give a line is in the published copy, and every key of a line is decided here', () => {
  assert.deepEqual(Object.keys(CONNECTOR_KEYS).filter((key) => !(key in LINE_LOOKS) && !(key in LINE_NOT_LOOKS)), [], 'new line keys: does a visitor see them?')
  const nodes = ['a', 'b'].map((id, i) => ({ options: { id, text: id, xPos: i * 300, yPos: 0, width: 100, height: 60 }, relationships: { associations: i ? [] : [{ parentId: 'a', childId: 'b', ...LINE_LOOKS }] } }))
  const [line] = JSON.parse(playerSlateCopy({ options: { name: 'Plan' }, nodes }, { solids: true })).nodes[0].relationships.associations
  for (const [key, value] of Object.entries(LINE_LOOKS)) assert.deepEqual(line[key], value, key)
})

const STOPS = [{ offset: 0, color: '#f7f2e9' }, { offset: 0.35, color: '#eadfcb', opacity: 0.8 }, { offset: 1, color: '#c9d8e8' }]
const BACKGROUNDS = [
  { color: '#f7f2e9', gradient: { type: 'linear', angle: 160, stops: STOPS }, grain: { opacity: 0.08, frequency: 0.7, seed: 12 }, glows: [{ x: 40, y: -30, radius: 600, color: '#ffd27a', opacity: 0.5 }, { x: 900, y: 500, radius: 420, color: '#7ab8ff', opacity: 0.35 }] },
  { color: '#0b1a2e', gradient: { type: 'radial', colors: ['#1456b8', '#0b3b8c'] } },
  { color: '#0b1a2e', picture: { url: 'https://x.example/quokka.jpg', fit: 'contain', dim: 0.4 } },
]
const PICTURE = { backgroundImage: 'a background picture is a person\'s own, and is not published: its color shows', backgroundSize: 'the picture\'s', backgroundDim: 'the picture\'s' }
const SLATE_NOT_LOOKS = {
  description: 'words about the slate, not on it', mindMapMode: 'editing only', autoResizeNodesBasedOnText: 'editing only: a note is published at its size', showGrid: 'editing only', snapToObjects: 'editing only',
  defaultLineColor: 'the color of the next line; each line has its own', infographic: 'how it was made, not what is drawn',
}
const slateCopy = (options, solids = true) => JSON.parse(playerSlateCopy({ options: { name: 'Plan', ...options }, nodes: [] }, { solids })).options
test('every look a plan can give a background is in the published copy, and every key of a slate is decided here', () => {
  assert.deepEqual(Object.keys(SLATE_KEYS).filter((key) => !['name', 'background', 'style', 'space3d'].includes(key) && !(key in SLATE_NOT_LOOKS)), [], 'new slate keys: does a visitor see them?')
  for (const background of BACKGROUNDS) {
    const slate = { options: {}, nodes: [] }
    SLATE_KEYS.background.store(slate, background)
    const { containerStyle } = slateCopy(slate.options)
    for (const [key, value] of Object.entries(slate.options.containerStyle)) assert.deepEqual(containerStyle[key], key in PICTURE ? undefined : value, `${background.gradient?.type ?? 'picture'}: ${key}`)
    assert.doesNotMatch(JSON.stringify(containerStyle), /quokka/)
  }
  const [{ grain, glows, ...plain }] = BACKGROUNDS, was = { options: {}, nodes: [] }, now = { options: {}, nodes: [] }
  SLATE_KEYS.background.store(was, { ...plain, gradient: { type: 'linear', angle: 160, colors: STOPS.map((stop) => stop.color) } }); SLATE_KEYS.background.store(now, BACKGROUNDS[0])
  assert.deepEqual(slateCopy(now.options, false), slateCopy(was.options, false), 'where 3D is off the copy is what it was')
})

test('a background\'s looks have the parts that are drawn and nothing else', () => {
  const many = (one) => Array.from({ length: 30 }, () => one)
  const { containerStyle: got } = slateCopy({ containerStyle: {
    backgroundColor: '#ffffff', secret: 'quokka',
    backgroundGradientStops: [{ offset: 0, color: '#fff', by: 'quokka' }, { offset: 'quokka', color: '#fff' }, { offset: 1, color: 'quokka'.repeat(40) }, { offset: 1, color: 'url(https://x.example/quokka.png)' }, null, { offset: 1, color: '#000', opacity: 'quokka' }],
    backgroundGlows: many({ x: 1, y: 2, radius: 30, color: '#fff', opacity: 0.5, by: 'quokka' }), backgroundGrain: { opacity: 0.1, seed: 'quokka', by: 'quokka' },
  } })
  assert.deepEqual(got, { backgroundColor: '#ffffff', backgroundGradientStops: [{ color: '#fff', offset: 0 }, { color: '#000', offset: 1 }], backgroundGlows: many({ color: '#fff', x: 1, y: 2, radius: 30, opacity: 0.5 }).slice(0, 4), backgroundGrain: { opacity: 0.1 } })
  for (const wrong of [null, 'red', 7, [], {}, [null], [7]]) assert.deepEqual(slateCopy({ containerStyle: { backgroundColor: '#ffffff', backgroundGradientStops: wrong, backgroundGlows: wrong, backgroundGrain: wrong } }).containerStyle, { backgroundColor: '#ffffff' }, JSON.stringify(wrong))
})

// Our own talks and infographics as they are drawn, against the copy a visitor is given: what is not in it is named, with the reason.
const LEFT_OUT = {
  ...NOT_LOOKS, ...PICTURE, animate: NOT_LOOKS.animation, animations: NOT_LOOKS.animation, sbPart: NOT_LOOKS.part, name: 'its name in code, never shown',
  defaultShaped: 'editing only: how it was made', lineColor: 'of the next line drawn from it; each line has its own', lineWidth: 'the same', 'line.id': 'a line is kept as its two notes',
  image: 'a person\'s own picture is not published; a worn style\'s is (styleRole)',
}
test('our own talks and infographics: the published copy has every look the slate has', () => {
  const made = [
    ...[...CATALOG_DECKS, ...LIBRARY_TALKS].map((entry) => [entry.slug, catalogDeckContent(entry, applyPlanToJSON).slate]),
    ...LIBRARY_INFOGRAPHICS.map((entry) => [entry.slug, infographicShowcaseContent(entry, applyPlanToJSON).slate]),
    ...showcasePresentations.map((entry) => [entry.slug, entry.slate]),
  ]
  const lost = {}, behind = { backgroundGlows: 0, backgroundGrain: 0 } // (none of ours has stops at places of their own: the test above has them)
  const miss = (key, slug) => { if (!(key in LEFT_OUT)) (lost[key] ??= new Set()).add(slug) }
  for (const [slug, slate] of made) {
    const copy = JSON.parse(playerSlateCopy(slate, { solids: true })), notes = new Map(copy.nodes.map((node) => [String(node.options.id), node]))
    for (const [key, value] of Object.entries(slate.options.containerStyle ?? {})) { if (value !== undefined && !(key in (copy.options.containerStyle ?? {}))) miss(key, slug); if (key in behind && value) behind[key] += 1 }
    for (const node of slate.nodes) {
      const its = notes.get(String(node.options.id)); assert.ok(its, `${slug}: ${node.options.id}`)
      for (const [key, value] of Object.entries(node.options)) if (value !== undefined && value !== null && !(key in its.options)) miss(key, slug)
      for (const [i, line] of (node.relationships?.associations ?? []).entries()) for (const [key, value] of Object.entries(line)) if (value !== undefined && value !== null && value !== '' && !(key in (its.relationships.associations[i] ?? {}))) miss(`line.${key}`, slug)
    }
  }
  assert.ok(Object.values(behind).every((n) => n > 3), `our own backgrounds have these looks: ${JSON.stringify(behind)}`)
  assert.deepEqual(Object.fromEntries(Object.entries(lost).map(([key, slugs]) => [key, [...slugs].slice(0, 5)])), {}, 'a look of ours no visitor sees: put it in the copy, or in LEFT_OUT with the reason')
})
