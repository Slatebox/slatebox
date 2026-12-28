// The slate IS the presentation (owner, 2026-11-25). A slate wears a style (options.style, one slate property that
// replaced themes): its background, its notes' outlines, fills, fonts and colors, its lines, and the style's art
// (title cards, kickers, numbers, quotes, captions, bolts, bursts, ribbons, stars, grids) as real notes on the canvas.
// Present only frames, flies, dims and reveals those notes (deck version 5) and draws nothing of its own.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { DEFAULT_FONTS, validatePlan } from 'slateboxjs/operations'
import {
  BAKED_DECK_VERSION, DECOR_ROLES, STYLE_ROLES, cameraDeck, isDecoration, isStyleArt, playableDeck, styleRecord, takeOffStyle, wearStyle, wordsOf, wornStyle,
} from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { fitFrame, overviewBox, WORN_OVERVIEW } from '../web/app/imports/ui/components/presentations/presentationFraming.mjs'
import { PREVIEW_ASPECT, previewFrame } from '../web/app/imports/ui/components/presentations/previewFrame.mjs'
import { slateDrawing } from '../web/app/imports/ui/components/presentations/slateDrawing.mjs'
import { composeDeck, localDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { styledDeck } from '../web/app/imports/ui/components/presentations/pageLook.mjs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { STYLES, STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { emphasis, presentedSlate } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { playerSlateCopy, sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { slateLayout, storedSlateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { pushInDeckRecord } from '../web/app/imports/ui/components/presentations/presentationPushIns.mjs'
import { gunzipSync } from 'node:zlib'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { slateOfLayout, whatIsSlatebox } from './presentation-fixtures.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const read = (path) => readFileSync(join(app, path), 'utf8')
const boxOf = (node) => ({ x: node.options.xPos, y: node.options.yPos, width: node.options.width, height: node.options.height })
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
// Layering a style means on purpose (a backdrop behind a title, the route behind the map, stars behind everything).
const BEHIND = new Set(['decor', 'backdrop', 'route', 'ribbon'])
const wearSix = () => showcasePresentations.map((entry) => ({ entry, ...wearStyle(entry.slate, { id: entry.look.style }, { direction: entry.look.direction, name: entry.title }) }))

test('the six decks wear their styles with nothing on top of anything: zero overlapping notes across all steps', () => {
  for (const { entry, slate } of wearSix()) {
    const solid = slate.nodes.filter((node) => !BEHIND.has(node.options.styleRole))
    const hits = []
    for (let i = 0; i < solid.length; i += 1) for (let j = i + 1; j < solid.length; j += 1) if (overlaps(boxOf(solid[i]), boxOf(solid[j]))) hits.push(`${solid[i].options.id} × ${solid[j].options.id}`)
    assert.deepEqual(hits, [], entry.slug)
    assert.ok(slate.nodes.length < 5000, entry.slug)
  }
})

test('each step frames what it lights and reveals; a worn deck has one geometry and fonts the instance offers', () => {
  for (const { entry, slate, deck } of wearSix()) {
    assert.equal(deck.version, BAKED_DECK_VERSION)
    const byId = new Map(slate.nodes.map((node) => [node.options.id, node]))
    deck.steps.forEach((step, index) => {
      const pad = Math.max(step.box.width, step.box.height) * 0.02
      for (const id of step.own) {
        const b = boxOf(byId.get(id))
        assert.ok(b.x >= step.box.x - pad && b.y >= step.box.y - pad && b.x + b.width <= step.box.x + step.box.width + pad && b.y + b.height <= step.box.y + step.box.height + pad, `${entry.slug} step ${index}: ${id} in frame`)
      }
      for (const id of [...step.own, ...step.hide, ...(step.lit === 'all' ? [] : step.lit)]) assert.ok(byId.has(id), `${entry.slug} step ${index}: ${id} is a note of the slate`)
    })
    for (const node of slate.nodes) {
      assert.equal(node.options.p, undefined, `${entry.slug}: no phone geometry`)
      if (node.options.fontFamily && node.options.text) assert.ok(DEFAULT_FONTS.includes(node.options.fontFamily) || /arial/i.test(node.options.fontFamily), `${entry.slug}: ${node.options.fontFamily}`)
      if (node.options.styleRole) assert.ok(STYLE_ROLES.includes(node.options.styleRole), node.options.styleRole)
      if (node.options.shape === 'custom') assert.ok(node.options.vectorPath && node.options.shapeRef, `${entry.slug}: ${node.options.id} is a checked custom shape`)
    }
    // Captions and kickers are real notes, revealed with their step.
    assert.ok(slate.nodes.some((node) => node.options.styleRole === 'caption'), entry.slug + ': captions are notes')
    // Decoration is locked (unlock to edit); words are ordinary notes.
    for (const node of slate.nodes.filter(isStyleArt)) assert.equal(Boolean(node.options.isLocked), DECOR_ROLES.includes(node.options.styleRole), node.options.id)
  }
})

test('every style wears onto a slate: background, record, skin on the notes, idempotent, A then B keeps every word of the slate and leaves none of A\'s own art behind', () => {
  const plain = slateOfLayout(whatIsSlatebox(), 'What is Slatebox')
  const words = (doc) => doc.nodes.map((node) => wordsOf(node.options.text)).filter(Boolean)
  for (const id of STYLE_IDS) {
    const { slate } = wearStyle(plain, { id })
    assert.equal(slate.options.containerStyle.backgroundColor, STYLES[id].bg, id)
    assert.deepEqual({ ...slate.options.style, mark: undefined }, { id, v: 5, mark: undefined }, id)
    assert.deepEqual(wornStyle(slate), { id, v: 5 })
    for (const source of plain.nodes) {
      const mine = slate.nodes.find((node) => node.options.id === source.options.id)
      assert.equal(mine.options.text, source.options.text, `${id}: words kept`)
      assert.ok(mine.options.fontFamily && mine.options.fontFamily !== source.options.fontFamily || mine.options.backgroundColor !== source.options.backgroundColor, `${id}: ${source.options.id} wears the style`)
    }
    // Wearing it again changes nothing; wearing another style over it replaces only A's wordless decoration.
    // (but for the mark each write leaves for the slate's own record: style-mark.mjs)
    const unmarked = (doc) => { const out = structuredClone(doc); delete out.options.style.mark; delete out.options.styleOriginal.by; return out }
    assert.deepEqual(unmarked(wearStyle(slate, { id }).slate), unmarked(slate), `${id}: idempotent`)
    const other = STYLE_IDS[(STYLE_IDS.indexOf(id) + 1) % STYLE_IDS.length]
    const over = wearStyle(slate, { id: other }).slate
    const decorOfA = slate.nodes.filter((node) => isStyleArt(node) && !wordsOf(node.options.text)).map((node) => node.options.id)
    const fresh = new Set(wearStyle(plain, { id: other }).slate.nodes.map((node) => node.options.id))
    assert.deepEqual(over.nodes.filter((node) => decorOfA.includes(node.options.id) && !fresh.has(node.options.id)).map((node) => node.options.id), [], `${id} → ${other}: none of ${id}'s decoration left`)
    const after = words(over)
    for (const said of words(plain)) assert.ok(after.includes(said), `${id} → ${other}: "${said}" kept`)
    // A's titles and captions (words it wrote, nobody touched) are A's: restyled where B has the same art, else
    // gone, so B over A holds as many notes as B over the plain slate (nothing piles up).
    assert.equal(over.nodes.length, wearStyle(plain, { id: other }).slate.nodes.length, `${id} → ${other}: nothing of ${id} piles up`)
    // Removing it takes off the decoration, the words it wrote and the record; every note of the slate's own stays.
    const off = takeOffStyle(slate)
    assert.equal(off.nodes.filter(isStyleArt).length, 0)
    assert.equal(off.options.style, undefined)
    assert.deepEqual(words(off).sort(), words(plain).sort())
    for (const source of plain.nodes) assert.ok(off.nodes.some((node) => node.options.id === source.options.id))
  }
})

test('worn from the slate settings (no presentation), a style brings its look and its decoration, no invented words', () => {
  const plain = slateOfLayout(whatIsSlatebox(), 'What is Slatebox')
  const { slate, deck } = wearStyle(plain, { id: 'voyage' }, { ambient: true })
  assert.equal(deck, null)
  const art = slate.nodes.filter(isStyleArt)
  assert.ok(art.length > 0, 'the star field and orbits come')
  assert.ok(art.every((node) => node.options.styleRole === 'decor' && !node.options.text))
})

test('the style record is what the engine contract accepts (update_slate style)', () => {
  for (const id of STYLE_IDS) {
    const plan = { message: 'wear', operations: [{ kind: 'update_slate', changes: { style: styleRecord({ id }) } }] }
    assert.deepEqual(validatePlan(plan).errors, [], id)
  }
})

test('the layout Present plans from never counts a worn style\'s art as the slate\'s notes', () => {
  const entry = showcasePresentations[0]
  const { slate } = wearStyle(entry.slate, { id: entry.look.style }, { direction: entry.look.direction })
  const ids = []
  const walk = (list) => (list || []).forEach((node) => { ids.push(node.nodeId); walk(node.childrenNodes) })
  walk(storedSlateLayout(slate).nodes)
  assert.deepEqual(ids.sort(), entry.slate.nodes.map((node) => node.options.id).sort())
})

test('Present draws nothing of its own: the player loads the slate unchanged, and only dims, hides and reveals its notes', () => {
  const { slate, deck } = wearSix()[0]
  const presented = presentedSlate(slate)
  // Every field that draws anything is the slate's own (only interaction flags are added).
  const LOOK = ['xPos', 'yPos', 'width', 'height', 'backgroundColor', 'fontFamily', 'fontSize', 'fontColor', 'foregroundColor', 'vectorPath', 'shape', 'image', 'text', 'opacity', 'rotate', 'styleRole']
  presented.nodes.forEach((node, index) => LOOK.forEach((key) => assert.deepEqual(node.options[key], slate.nodes[index].options[key], `${node.options.id}.${key}`)))
  assert.deepEqual(presented.options.containerStyle, slate.options.containerStyle)
  assert.equal(presented.nodes.length, slate.nodes.length, 'no note added by the player')
  const ids = slate.nodes.map((node) => node.options.id)
  deck.steps.forEach((step, index) => {
    const levels = emphasis(deck, index, ids)
    assert.deepEqual([...levels.keys()], ids)
    for (const value of levels.values()) assert.ok(value >= 0 && value <= 1)
    for (const id of step.own) assert.equal(levels.get(id), 1, `step ${index}: its own notes are lit`)
  })
  // The player's code has none of the old drawing: no skin, stage notes, painted background, caption overlay, step
  // dots, phone geometry or web-font link.
  for (const file of ['imports/ui/components/presentations/livePresenter.mjs', 'imports/ui/components/presentations/LiveStage.jsx', 'imports/ui/components/presentations/BasePresent.jsx', 'imports/ui/components/PresentPublishedSlate.jsx', 'imports/ui/components/presentations/FollowPresentation.jsx']) {
    const source = read(file)
    assert.doesNotMatch(source, /stageNotes|deck\.skin|sbp-cap|sbp-route|fonts\.googleapis|style\.bg\b|composeDeck|resolveStyle\(/, file)
  }
})

test('an older deck plays the slate as drawn: one camera step per saved step, nothing added', () => {
  const plain = slateOfLayout(whatIsSlatebox(), 'What is Slatebox')
  const ids = plain.nodes.map((node) => node.options.id)
  const deck = playableDeck({ deck: { version: 4, steps: [] }, viewpoints: [{ nodeIds: [ids[0]] }, { nodeIds: ['gone'] }, { nodeIds: ids.slice(1, 3) }], slateJSON: plain })
  assert.equal(deck.version, 5)
  assert.equal(deck.steps.length, 3, 'the presenter counts the saved steps')
  assert.deepEqual(deck.steps[0].lit, [ids[0]])
  assert.equal(deck.steps[1].lit, 'all', 'a step whose notes are gone frames the whole slate')
  assert.ok(deck.steps.every((step) => step.own.length === 0 && step.hide.length === 0))
  assert.equal(cameraDeck(plain, []).steps.length, 1, 'no steps: the whole slate')
  assert.equal(playableDeck({}), null)
})

test('a worn deck sent by a browser is kept only as camera steps, made safe', () => {
  const { deck } = wearSix()[1]
  const clean = sanitizeBakedDeck(JSON.parse(JSON.stringify(deck)))
  assert.equal(clean.version, 5)
  assert.equal(clean.steps.length, deck.steps.length)
  assert.deepEqual(clean.steps.map((step) => step.box), deck.steps.map((step) => step.box))
  assert.equal(sanitizeBakedDeck({ version: 4, steps: [] }), null)
  const hostile = sanitizeBakedDeck({ version: 5, style: { id: 'nope', evil: 1 }, steps: [{ box: { x: 'a', y: 1, width: -5, height: 2 }, lit: [{ $gt: '' }, 'a'], camera: { roll: 900, fill: 9 }, reveal: 'explode', narrative: 'x'.repeat(999), extra: 1 }] })
  assert.deepEqual(hostile.steps[0].box, { x: 0, y: 1, width: 1, height: 2 })
  assert.deepEqual(hostile.steps[0].lit, ['a'])
  assert.equal(hostile.steps[0].camera.roll, 30)
  assert.equal(hostile.steps[0].reveal, 'fade')
  assert.equal(hostile.steps[0].narrative.length, 200)
  assert.equal(hostile.steps[0].extra, undefined)
  assert.equal(hostile.style.id, 'voyage')
})

test('a published worn slate carries its art, its background and its record; a person\'s own pictures stay unpublished', () => {
  const { slate } = wearSix()[2]
  slate.nodes.push({ options: { id: 'mine', text: 'Mine', xPos: 0, yPos: 0, width: 50, height: 50, image: 'https://private.example/me.png' }, relationships: { associations: [] } })
  const copy = JSON.parse(playerSlateCopy(slate))
  assert.equal(copy.options.containerStyle.backgroundColor, STYLES.editorial.bg)
  assert.deepEqual(copy.options.style, { id: 'editorial', v: 5 })
  assert.equal(copy.nodes.length, slate.nodes.length)
  const art = copy.nodes.filter((node) => node.options.styleRole)
  assert.equal(art.length, slate.nodes.filter(isStyleArt).length)
  assert.ok(art.some((node) => node.options.image?.startsWith('data:image/svg+xml')), 'the style\'s drawn pictures')
  assert.ok(art.some((node) => node.options.shape === 'custom' && node.options.textBox && node.options.shapeRef), 'custom outlines with their text boxes')
  assert.equal(copy.nodes.find((node) => node.options.id === 'mine').options.image, undefined)
})

test('dark mode never repaints a worn style: every style\'s background is a background somebody chose', async () => {
  const { followsTheme, canvasMode } = await import('../web/app/imports/ui/common/canvasTheme.mjs')
  for (const id of STYLE_IDS) {
    const { slate } = wearStyle(slateOfLayout(whatIsSlatebox()), { id })
    assert.equal(followsTheme(slate.options.containerStyle), false, id)
    assert.equal(canvasMode('dark', slate.options.containerStyle), canvasMode('light', slate.options.containerStyle), id)
  }
})

test('every face a style draws in is served by the app itself (no font host), under its licence', () => {
  const css = read('public/fonts/fonts.css')
  const faces = new Set(Object.values(STYLES).flatMap((style) => [style.fonts.display, style.fonts.body, style.chrome.captionFont, style.chrome.kickerFont]))
  for (const face of faces) assert.match(css, new RegExp(`font-family: '${face}'`), face)
  for (const dir of ['anton', 'space-grotesk', 'fraunces', 'inter', 'ibm-plex-mono', 'abril-fatface', 'pt-sans']) assert.match(read(`public/fonts/${dir}/OFL.txt`), /SIL Open Font License|OFL/, dir)
  assert.doesNotMatch(css, /googleapis|gstatic/)
})

test('the owner of a copy plays the worn deck: the kept deck Present loads carries its version 5 steps', () => {
  // Found in the browser (Make it yours, then Present): without the deck, styledDeck (pageLook.mjs) composed the
  // direction again over the styled slate, art and all, and framed the whole slate on every step.
  const source = read('server/methods/presentations.js')
  const load = source.slice(source.indexOf('async function loadPresentation'), source.indexOf('method[CONSTANTS.methods.presentations.load]'))
  assert.match(load, /deck: existingPresentation\.deck \?\? null/)
  const steps = [{ nodeIds: ['a'], box: { x: 1, y: 2, width: 3, height: 4 } }], deck = { version: 5, steps, style: { id: 'neon' } }
  const { viewpoints, look } = styledDeck({ deck, direction: { title: 'T', steps: [{ layout: 'group', nodeIds: ['a'] }] } }, { nodes: [] })
  assert.equal(viewpoints, steps); assert.equal(look.deck, deck); assert.equal(look.style.id, 'neon')
  assert.match(read('imports/ui/components/PresentSlate.jsx'), /styledDeck\(result, layout\)/)
})

test('the Slate style panel wears the style on the live engine, not on the JSON copy the currentSlate atom keeps', () => {
  // Found in the browser: the atom holds exportJSON's plain object, so every chip failed with
  // "slate.exportJSON is not a function" and nothing was worn.
  const panel = read('imports/ui/components/slate/SlateStyle.jsx')
  assert.doesNotMatch(panel, /currentSlate/)
  assert.match(panel, /export default function SlateStyle\(\{ slate = null/)
  assert.match(read('imports/ui/components/SlateDrawer.jsx'), /<SlateStyle slate=\{slate\} \/>/)
})

// Notes in a grid of `across` columns, as a person places them.
const grid = (count, across) => ({ options: { name: 'Orchard' }, nodes: Array.from({ length: count }, (_, i) => ({
  options: { id: `own-${i}`, text: `Note ${i}`, xPos: 5000 + (i % across) * 220, yPos: 5000 + Math.floor(i / across) * 110, width: 180, height: 70 },
  relationships: { associations: [] },
})) })
const parts = (slate) => slate.nodes.map((node) => ({ box: { x: node.options.xPos, y: node.options.yPos, width: node.options.width, height: node.options.height }, art: isDecoration(node) }))

test('an overview of a slate that wears a style frames the notes, never the decoration: 70 to 80% of the width or height, all eight styles', () => {
  const screens = { desktop: { width: 1440, height: 900, bottom: 70 }, phone: { width: 390, height: 844, bottom: 80 } }
  const slates = { one: grid(1, 1), four: grid(4, 4), forty: grid(40, 8), wide: grid(14, 14), tall: grid(14, 1) }
  let dressed = 0
  for (const id of STYLE_IDS) {
    for (const [name, plain] of Object.entries(slates)) {
      const { slate } = wearStyle(plain, { id }, { ambient: true })
      const all = parts(slate)
      const { box, worn } = overviewBox(all)
      // (a style that adds no decoration: the drawing says that it wears one)
      if (all.some((part) => part.art)) { dressed += 1; assert.equal(worn, true) }
      assert.deepEqual(overviewBox(all, { dressed: true }), { box, worn: true }, `${id}, ${name}`)
      const own = overviewBox(all.filter((part) => !part.art)).box
      assert.deepEqual(box, own, `${id}, ${name}: the notes alone`)
      for (const [where, screen] of Object.entries(screens)) {
        const { scale } = fitFrame({ ...box, rotation: 0 }, screen, WORN_OVERVIEW)
        const takes = Math.max((box.width * scale) / screen.width, (box.height * scale) / screen.height)
        assert.ok(takes >= 0.7 && takes <= 0.8, `${id}, ${name}, ${where}: ${takes.toFixed(2)}`)
      }
    }
  }
  assert.ok(dressed >= 5, `${dressed} slates with decoration`)
})

test('a slate without a style is framed as before, and art with a person\'s own words or picture is theirs', () => {
  const plain = parts(grid(4, 4))
  assert.equal(overviewBox(plain).worn, false)
  assert.deepEqual(overviewBox([]), { box: null, worn: false })
  const screen = { width: 1440, height: 900, bottom: 70 }
  const frame = { width: 840, height: 70 }
  assert.deepEqual(fitFrame(frame, screen, undefined), fitFrame(frame, screen))
  assert.equal(fitFrame(frame, screen).scale, (1440 - 72) / 840)
  // Nothing but decoration: all of it, as before.
  assert.deepEqual(overviewBox(plain.map((part) => ({ ...part, art: true }))), { box: overviewBox(plain).box, worn: false })
  const { slate } = wearStyle(slateOfLayout(whatIsSlatebox()), { id: 'neon' })
  const art = slate.nodes.find((node) => isDecoration(node) && wordsOf(node.options.text))
  assert.ok(art, 'neon draws words of its own')
  assert.equal(isDecoration({ options: { ...art.options, text: 'My own words' } }), false)
  assert.equal(isDecoration({ options: { ...art.options, image: '/mine.png' } }), false)
  assert.equal(isDecoration({ options: { ...art.options, xPos: art.options.xPos + 300 } }), true, 'moved, it still decorates')
  assert.equal(isDecoration(slate.nodes.find((node) => !isStyleArt(node))), false)
})

test('the decoration is marked in the drawing itself, so a follower\'s page and a published one frame the same', () => {
  const ui = (file) => readFileSync(new URL(`../web/app/imports/ui/components/presentations/${file}`, import.meta.url), 'utf8')
  assert.match(ui('prepareSlateSurface.js'), /element\.setAttribute\(STYLE_ART, '1'\)/)
  assert.match(ui('BasePresent.jsx'), /art: element\.hasAttribute\(STYLE_ART\)/)
  assert.match(ui('prepareSlateSurface.js'), /if \(wornStyle\(\{ options: \(slate\.v2 \|\| slate\)\.options \}\)\) svgElement\.setAttribute\(STYLE_WORN, '1'\)/)
  assert.match(ui('BasePresent.jsx'), /overviewBox\(parts, \{ dressed: svg\.hasAttribute\(STYLE_WORN\) \}\)/)
  const drawing = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9" data-style-worn="1"><g data-node-id="ring" data-style-art="1"><path d="M0 0L9 9"/></g></svg>'
  assert.match(slateDrawing(drawing), /data-style-art="1"/)
  assert.match(slateDrawing(drawing), /<svg[^>]* data-style-worn="1"/)
})

test('a talk planned before its slate got a style opens on the notes: its opening frames everything, and decoration is not counted', () => {
  for (const id of STYLE_IDS) for (const plain of [grid(4, 4), grid(40, 8)]) {
    const { slate } = wearStyle(plain, { id }, { ambient: true })
    const { x, y, width, height } = overviewBox(parts(plain)).box
    for (const nodeIds of ['all', [], undefined]) {
      const [opening] = playableDeck({ viewpoints: [{ layout: 'title', nodeIds }], slateJSON: slate }).steps
      assert.deepEqual([opening.box.x, opening.box.y, opening.box.width, opening.box.height], [x, y, width, height], `${id}, ${nodeIds}`)
    }
  }
})

const composeSteps = (slate, direction, id) => {
  const boxes = slate.nodes.map(boxOf), left = Math.min(...boxes.map((box) => box.x)), top = Math.min(...boxes.map((box) => box.y))
  const nodes = slate.nodes.map((node, at) => ({ nodeId: node.options.id, description: node.options.text || '', childrenNodes: [],
    metrics: { rotation: 0, bbox: { ...boxes[at], x: boxes[at].x - left, y: boxes[at].y - top } } }))
  return composeDeck({ nodes }, direction, { style: id }).steps
}

test('a talk laid out again on a slate that got a style since: a step that names the decoration with the notes frames the notes', () => {
  let named = 0
  for (const id of STYLE_IDS) for (const plain of [grid(4, 4), grid(40, 8)]) {
    const { slate } = wearStyle(plain, { id }, { ambient: true })
    // as the presenter composes a kept plan: from the engine's layout, every note the slate draws, its decoration included
    const steps = composeSteps(slate, localDirection(layoutOfNodes(plain.nodes).layout, { name: 'Plan', style: id }), id)
    const decoration = new Set(slate.nodes.filter(isDecoration).map((node) => node.options.id))
    const { x, y, width, height } = overviewBox(parts(plain)).box
    const deck = playableDeck({ viewpoints: steps, slateJSON: slate }), played = deck.steps, everyId = slate.nodes.map((node) => node.options.id)
    // Someone who follows is sent each step's notes and words (PresentSlate.jsx onDeck) and plays them the same way.
    const sent = steps.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration }))
    const followed = playableDeck({ viewpoints: JSON.parse(JSON.stringify(sent)), slateJSON: slate })
    played.forEach((step, at) => {
      assert.deepEqual(followed.steps[at].box, step.box, `${id}, step ${at}: the same frame`)
      assert.deepEqual([...emphasis(followed, at, everyId)], [...emphasis(deck, at, everyId)], `${id}, step ${at}: as bright as for the presenter`)
    })
    steps.forEach((step, at) => {
      if (!step.nodeIds?.some((one) => decoration.has(String(one)))) return
      named += 1
      const { box, lit, nodeIds } = played[at]
      assert.ok(box.x >= x && box.y >= y && box.x + box.width <= x + width && box.y + box.height <= y + height, `${id}, step ${at}: nothing beside the notes`)
      assert.ok(nodeIds.length && !nodeIds.some((one) => decoration.has(one)), 'a phone holds only the notes in its frame')
      assert.ok(lit.some((one) => decoration.has(one)), 'the decoration stays lit behind them')
      assert.ok([...emphasis(deck, at, everyId)].every(([one, light]) => light === 1 || !decoration.has(one)), 'and is not dimmed')
    })
  }
  assert.ok(named >= 6, `${named} steps that name decoration`)
  // Nothing but decoration named: that is what the step shows.
  const { slate } = wearStyle(grid(4, 4), { id: 'voyage' }, { ambient: true })
  const star = slate.nodes.find(isDecoration).options
  const alone = playableDeck({ viewpoints: [{ nodeIds: [star.id] }], slateJSON: slate }).steps[0].box
  assert.ok(Math.abs(alone.width - star.width) < 1e-6 && Math.abs(alone.x - star.xPos) < 1e-6)
})

test('the first page of a file, and a step whose notes are gone, frame the notes and not the decoration', () => {
  const { slate } = wearStyle(grid(4, 4), { id: 'voyage' }, { ambient: true })
  assert.ok(slate.nodes.some(isDecoration), 'a sky and its rings')
  const own = overviewBox(parts(slate)).box
  const ids = slate.nodes.filter((node) => !isStyleArt(node)).map((node) => node.options.id)
  for (const viewpoints of [[{ nodeIds: ids }], [], [{ nodeIds: ['gone'] }]]) {
    const { x, y, width, height } = cameraDeck(slate, viewpoints).steps[0].box
    assert.deepEqual({ x, y, width, height }, own)
  }
})

test('a link\'s preview of a slate that wears a style shows its notes large; without decoration the slate is pictured whole', () => {
  for (const plain of [grid(1, 1), grid(4, 4), grid(14, 14), grid(14, 1)]) {
    assert.equal(previewFrame(plain.nodes), null)
    const { slate } = wearStyle(plain, { id: 'voyage' }, { ambient: true })
    const frame = previewFrame(slate.nodes)
    const own = overviewBox(parts(slate)).box
    assert.ok(Math.abs(frame.width / frame.height - PREVIEW_ASPECT) < 1e-9)
    const takes = Math.max(own.width / frame.width, own.height / frame.height)
    assert.ok(takes >= 0.7 && takes <= 0.8, takes.toFixed(2))
    assert.ok(own.x >= frame.x && own.y >= frame.y && own.x + own.width <= frame.x + frame.width && own.y + own.height <= frame.y + frame.height)
  }
  assert.equal(previewFrame([]), null)
})

test('a plain deck over a slate that wears a style shows none of the art that style made for its own steps, for the owner and for visitors', () => {
  const rows = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/published-rows/2.78.0.json.gz', import.meta.url))))
  const isStep = (id) => id.startsWith('sb-stage-'), idsOf = (slate) => slate.nodes.map((node) => String(node.options.id))
  for (const name of ['in stage', 'in calm', 'in journey', 'in voyage', 'in neon']) for (const lifted of [false, true]) {
    const { slate } = rows[name], ids = idsOf(slate), art = ids.filter(isStep)
    const { viewpoints } = pushInDeckRecord({ layout: slateLayout({ ...slate, nodes: slate.nodes.filter((node) => !String(node.options.id).startsWith('sb-')) }).layout, name: 'Plan' })
    const points = viewpoints.map((step, k) => (lifted && k === 2 ? { ...step, lift: { move: 'rise' } } : step))
    assert.ok(art.length > 10 && points.length > 3)
    const { steps } = playableDeck({ viewpoints: points, slateJSON: slate })
    steps.forEach((step, k) => {
      assert.deepEqual(art.filter((id) => !step.hide.includes(id)), [], `${name}, step ${k}${lifted ? ', with one in 3D' : ''}`)
      assert.ok(![...(Array.isArray(step.lit) ? step.lit : []), ...step.own, ...step.nodeIds].some(isStep), `${name}, step ${k}: nor does it light any`)
      assert.ok(step.hide.every(isStep), 'the style\'s sky and rings, and the slate\'s own notes, stay')
    })
    const visitors = playableDeck({ viewpoints: points, slateJSON: playerSlateCopy(slate) })
    assert.deepEqual(visitors.steps.map(({ hide, lit }) => [[...hide].sort(), lit]), steps.map(({ hide, lit }) => [[...hide].sort(), lit]), `${name}: a visitor is shown the same`)
  }
  // what somebody made their own stays, for everybody
  const { slate } = structuredClone(rows['in stage']), title = slate.nodes.find((node) => isStep(node.options.id) && node.options.styleRole === 'title')
  title.options.text = 'Mine now'
  for (const seen of [slate, playerSlateCopy(slate)]) assert.ok(playableDeck({ viewpoints: [{ nodeIds: ['a'] }], slateJSON: seen }).steps.every((step) => step.hide.length && !step.hide.includes(title.options.id)))
  // a library copy keeps no original: the words it came with stay
  delete slate.options.styleOriginal
  assert.ok(playableDeck({ viewpoints: [{ nodeIds: ['a'] }], slateJSON: slate }).steps.every((step) => step.hide.length === 0))
  // and a step about nothing but such a note shows it
  assert.ok(!playableDeck({ viewpoints: [{ nodeIds: [title.options.id] }], slateJSON: rows['in stage'].slate }).steps[0].hide.includes(title.options.id))
})
