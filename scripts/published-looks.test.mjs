// What a visitor of a published talk sees is what an agent, or a person, can give a slate. Every key a plan may set on a note, a
// line or the slate itself (slateboxjs/operations NODE_KEYS, CONNECTOR_KEYS, SLATE_KEYS) is named here: a look, with a value to try, or not a look, with the reason. A key the
// engine has and this file does not is a failure: decide what a visitor sees of it, then add it to one of the two lists.
import test from 'node:test'
import assert from 'node:assert/strict'
import { DESIGN_FIELDS, freshTextSet, wordsKey } from 'slateboxjs/design'
import { CONNECTOR_KEYS, NODE_KEYS, SLATE_KEYS, applyPlanToJSON, contractLists } from 'slateboxjs/operations'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'
import { SOLID_NOTE_OPTIONS } from '../web/app/imports/api/common/solids/note-options.mjs'
import { plainSetInTurns } from '../web/app/server/common/plain-stored.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { back, invitation, story } from './fixtures/design-page.mjs'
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
}
/** What makes a note a page of a design or a part of one: stored as options of their own, each decided under "a design" below. */
const DESIGN_KEYS = ['page', 'design']
const lists = typeof contractLists === 'function' ? contractLists({}) : {}
const font = lists.fonts?.[0] ?? 'Roboto'
const slateWith = (options) => ({ options: { name: 'Plan' }, nodes: [{ options: { id: 'a', text: 'A', xPos: 0, yPos: 0, width: 100, height: 60, ...options } }] })
const shown = async (options, solids = true) => JSON.parse(playerSlateCopy(await plainSetInTurns(slateWith(options)), { solids })).nodes[0].options

test('every look a plan can give a note is in the published copy, and every key of a note is decided here', async () => {
  const undecided = Object.keys(NODE_KEYS).filter((key) => !(key in LOOKS) && !(key in NOT_LOOKS) && !DESIGN_KEYS.includes(key))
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

// A design made in the studio. Every option the engine stores for one (slateboxjs/design DESIGN_FIELDS), and every part of a page.
const DESIGN_LOOKS = {
  page: 'its edge cuts what is on it', pageId: 'the page whose edge that is', textFit: 'how the words fit their box', textSet: 'where the words break, and their size',
  imageCrop: 'the part of a published picture that shows',
}
const DESIGN_NOT_LOOKS = {
  pageName: 'a label for whoever edits', pageIndex: 'the order in the studio', pageSet: 'which pages go together: for whoever edits', set: 'the same, and what it is for in the maker\'s words',
  look: 'the colors and fonts to choose from: each note has its own', styleRefs: 'which of them a note follows', partName: 'what a person calls the part', slot: 'a place still to be filled: marked for whoever edits',
}
const PAGE_LOOKS = ['unit', 'w', 'h']
const PAGE_NOT_LOOKS = { dpi: 'for print', bleed: 'for print', margin: 'a guide while a note is moved', safe: 'a guide while a note is moved', name: DESIGN_NOT_LOOKS.pageName, index: DESIGN_NOT_LOOKS.pageIndex, set: DESIGN_NOT_LOOKS.pageSet, look: DESIGN_NOT_LOOKS.look }
const PAGE = { v: 1, unit: 'px', w: 400, h: 300 }
const design = (...nodes) => ({ options: { name: 'Flyer', startTalk: { drawBrief: 'quokka' } }, nodes: nodes.map((options) => ({ options: { text: '', xPos: 0, yPos: 0, width: 100, height: 60, ...options } })) })
const designCopy = async (slate, on = { solids: true, designs: true }) => JSON.parse(playerSlateCopy(await plainSetInTurns(slate), on)).nodes.map((node) => node.options)
const laid = (options, lines) => ({ ...options, textSet: { k: wordsKey(options), size: 31.5, lines } })

test('every option of a design, and every part of a page, is decided here', () => {
  assert.deepEqual(DESIGN_FIELDS.filter((key) => !(key in DESIGN_LOOKS) && !(key in DESIGN_NOT_LOOKS)), [], 'new options of a design: does a visitor see them? Add each to DESIGN_LOOKS (and to the copy, designOf in presentationDeck.mjs) or to DESIGN_NOT_LOOKS')
  const parts = Object.keys(NODE_KEYS.page.spec({ ...lists, fonts: lists.fonts ?? [font] }).fields).map((key) => key.replace('?', ''))
  assert.ok(parts.includes('w'))
  assert.deepEqual(parts.filter((key) => !PAGE_LOOKS.includes(key) && !(key in PAGE_NOT_LOOKS)), [], 'new parts of a page')
})

test('a design keeps its page, how its words are laid out and the part of a picture that shows', async () => {
  const words = laid({ id: 'w', text: 'Bake sale on Saturday', xPos: 300, yPos: 20, width: 200, height: 80, fontSize: 40, fontFamily: 'Roboto', pageId: 'p', textFit: 'shrink' }, ['Bake sale ', 'on Saturday'])
  const crop = { x: 0.1, y: 0, w: 0.5, h: 1, flipX: true }
  const [page, line, art] = await designCopy(design(
    { id: 'p', width: 400, height: 300, backgroundColor: '#f7efe2', page: { ...PAGE, dpi: 300, bleed: 3, margin: 20, safe: 'story' }, pageName: 'quokka', pageIndex: 2, pageSet: 'quokka', look: { v: 1, name: 'quokka', tokens: { paper: '#ffffff' } } },
    { ...words, partName: 'quokka', slot: 'words', styleRefs: { text: 'ink' } },
    { id: 'a', pageId: 'p', styleRole: 'art', image: 'https://example.com/a.png', imageCrop: { ...crop, by: 'quokka' } },
  ))
  assert.deepEqual(page.page, PAGE)
  assert.equal(page.backgroundColor, '#f7efe2')
  assert.deepEqual([line.pageId, line.textFit, line.textSet.size, line.textSet.lines], ['p', 'shrink', 31.5, words.textSet.lines])
  assert.ok(freshTextSet(line), 'the layout is still true of the note in the copy')
  assert.deepEqual([art.pageId, art.imageCrop], ['p', crop])
  assert.doesNotMatch(JSON.stringify([page, line, art]), /quokka|styleRefs|slot/)
})

test('a layout stays true where a visitor is not told of a link, and goes when it is of other words, or of words cut short', async () => {
  const note = { id: 'w', text: 'Bake sale', width: 200, height: 80, fontSize: 40, textFit: 'fill' }
  const [linked] = await designCopy(design(laid({ ...note, link: { show: true, type: 'url', data: 'https://example.com/quokka' } }, ['Bake ', 'sale'])))
  assert.deepEqual(freshTextSet(linked)?.lines, ['Bake ', 'sale'])
  const before = laid({ ...note, text: 'The quokka is ill' }, ['The quokka ', 'is ill'])
  for (const stale of [{ ...before, text: 'Bake sale' }, { ...before, text: 'Bake sale', textSet: { ...before.textSet, k: wordsKey(note) } }]) {
    const [now] = await designCopy(design(stale))
    assert.deepEqual([now.text, now.textFit, 'textSet' in now], ['Bake sale', 'fill', false], 'what the note said before is not published')
  }
  const long = 'word '.repeat(2400), [cut] = await designCopy(design(laid({ ...note, text: long }, [long])))
  assert.ok(cut.text.length < long.length && !('textSet' in cut))
})

test('a person\'s own picture, a page a board still hides and a page nobody can read are not in a design\'s copy', async () => {
  const [own, off, no] = await designCopy(design(
    { id: 'own', image: 'https://example.com/quokka.jpg', imageCrop: { x: 0, y: 0, w: 0.5, h: 0.5 } },
    laid({ id: 'off', text: 'Bake sale', pageId: 'quokka', fontSize: 20 }, ['Bake sale']),
    { id: 'no', page: { v: 1, unit: 'quokka', w: 5, h: 5 }, pageId: { quokka: 1 }, textFit: 'quokka' },
  ))
  assert.ok(!('image' in own) && !('imageCrop' in own))
  assert.deepEqual([off.pageId, off.textFit, freshTextSet(off)?.lines], [undefined, 'grow', ['Bake sale']], 'its words break where they did, and the page is not named')
  assert.doesNotMatch(JSON.stringify([own, off, no]), /quokka/)
})

test('where the design studio is off, and for a slate without a design, the copy is what it was; 3D has no say in a design\'s', async () => {
  const made = { options: { name: 'Two' }, nodes: [...invitation(), ...back(), ...story()] }
  const bare = structuredClone(made)
  for (const { options } of bare.nodes) for (const key of DESIGN_FIELDS) delete options[key]
  const copy = (slate, on) => playerSlateCopy(slate, on)
  for (const solids of [true, false]) assert.equal(copy(made, { solids, designs: false }), copy(bare, { solids, designs: false }))
  assert.equal(copy(bare, { solids: false, designs: true }), copy(bare, { solids: false, designs: false }), 'without 3D, a slate without a design')
  // a design is whole without 3D: all that a visitor's copy lacks is what only 3D draws
  const drawn = { ...made, nodes: [...made.nodes, { options: { id: 'art', xPos: 0, yPos: 0, width: 90, height: 90, text: 'BIG', pageId: made.nodes[0].options.id, letterSpacing: 2, lineHeight: 0.9, textTransform: 'uppercase', elevation: 2,
    fillGradient: { type: 'linear', angle: 90, stops: STOPS }, artwork: { fit: 'contain', viewBox: '0 0 10 10' }, svgContent: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0H10V10Z" fill="#0fa3b1"/></svg>' }, relationships: { associations: [] } }] }
  const flat = JSON.parse(copy(drawn, { solids: false, designs: true })), whole = JSON.parse(copy(drawn, { solids: true, designs: true }))
  for (const { options } of whole.nodes) for (const key of ['groupId', ...SOLID_NOTE_OPTIONS]) delete options[key]
  assert.deepEqual(flat, whole)
  assert.match(flat.nodes.at(-1).options.svgContent, /0fa3b1/)
  assert.equal(copy(bare, { solids: true, designs: true }), copy(bare, { solids: true, designs: false }), 'a slate without a design')
  assert.notEqual(copy(made, { solids: true, designs: true }), copy(bare, { solids: true, designs: true }))
})

test('the words of a design\'s layouts have a limit of their own', async () => {
  const text = 'a '.repeat(4500), one = (i) => laid({ id: `n${i}`, text, width: 200, height: 80, textFit: 'fixed' }, [text])
  const got = await designCopy(design(...Array.from({ length: 130 }, (_, i) => one(i))))
  const carried = got.filter((options) => options.textSet).length
  assert.ok(carried > 50 && carried < 130, `${carried}`)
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
  ...NOT_LOOKS, ...PICTURE, ...DESIGN_NOT_LOOKS, animate: NOT_LOOKS.animation, animations: NOT_LOOKS.animation, sbPart: NOT_LOOKS.part, name: 'its name in code, never shown',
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
