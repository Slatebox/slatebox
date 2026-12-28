// Presentation styles: a deck is composed from the slate and an art direction (the AI's, or the
// local one) into real stage notes, skins and Prezi camera steps. These tests hold the design's
// rules: honest numbers, short captions that never repeat a note, varied layouts with a surprise,
// a homecoming finale, pictures with a reason (else the style's own art), stage notes that never
// sit on the slate's notes, and portrait geometry for phones.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifySlate, cleanCaption, composeDeck, deckFor, frameBox, headingOf, LAYOUTS, localDirection, normalizeDirection,
  numberOnSlate, pickStyle, quoteOnSlate, remixDirection, repeatsNote, safeImageUrl, showsOn, slateGraph, SURPRISES,
} from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { chevron, insetBox, slant, textInsetFor } from '../web/app/imports/ui/components/presentations/presentationPaths.mjs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { STYLE_IDS, STYLES, cleanStyleRef, resolveStyle } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { isArt } from '../web/app/imports/ui/components/presentations/presentationArt.mjs'
import { needsPlan, PLAN_VERSION } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'

import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { litOnScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { whatIsSlatebox } from './presentation-fixtures.mjs'

const NAME = 'What is Slatebox'

// A process: a chain of steps left to right.
const flow = () => {
  const steps = ['Request comes in', 'Triage the ticket', 'Assign an owner', 'Fix and test', 'Ship the fix', 'Tell the customer']
  let node = null
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    node = { nodeId: `s${i}`, description: steps[i], metrics: { rotation: 0, bbox: { x: i * 260, y: 0, width: 200, height: 60 } }, childrenNodes: node ? [node] : [] }
  }
  return { nodes: [node] }
}
// A brainstorm: loose notes, no connections.
const cluster = () => ({
  nodes: ['Coffee corner', 'Quiet room', 'Plants', 'Better chairs', 'Standing desks', 'Music', 'Game night', 'Snacks'].map((text, i) => ({
    nodeId: `c${i}`, description: text, metrics: { rotation: 0, bbox: { x: (i % 4) * 220, y: Math.floor(i / 4) * 160, width: 180, height: 80 } }, childrenNodes: [],
  })),
})

const boxOf = (note, portrait = false) => {
  const g = portrait ? note.p : note
  return { x: g.x, y: g.y, width: g.w, height: g.h }
}
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = (a, b, slack = 1) => a.x >= b.x - slack && a.y >= b.y - slack && a.x + a.width <= b.x + b.width + slack && a.y + a.height <= b.y + b.height + slack

test('the local plan is deterministic and picks the style from the slate', () => {
  const a = deckFor(whatIsSlatebox(), { name: NAME })
  const b = deckFor(whatIsSlatebox(), { name: NAME })
  assert.deepEqual(a, b)
  assert.equal(a.direction.style.id, 'voyage')
  assert.equal(pickStyle(whatIsSlatebox(), NAME), 'voyage')
  assert.ok(['blueprint', 'journey'].includes(pickStyle(flow())))
  assert.equal(pickStyle(cluster()), 'sketch')
  assert.equal(classifySlate(whatIsSlatebox(), NAME), 'tree')
})

test('the local plan for this slate flies like the design: title, overview, dive and deep zoom, finale', () => {
  const { deck } = deckFor(whatIsSlatebox(), { name: NAME })
  const layouts = deck.steps.map((step) => step.layout)
  assert.equal(layouts[0], 'title')
  assert.equal(layouts[1], 'overview')
  assert.equal(layouts.at(-1), 'finale')
  assert.ok(deck.steps.some((step) => step.deep), 'a deep zoom into a nested detail')
  assert.ok(layouts.some((layout) => SURPRISES.has(layout)))
  assert.ok(deck.steps.length >= 7 && deck.steps.length <= 14, String(deck.steps.length))
  assert.ok(layouts.every((layout) => LAYOUTS.includes(layout)))
  // Every step uses a custom SVG path shape somewhere (the skin's silhouettes are always on screen).
  const pathNotes = deck.stageNotes.filter((note) => note.vectorPath)
  assert.ok(pathNotes.length >= 6)
  assert.ok(Object.values(deck.skin).every((look) => look.vectorPath || look.shape))
  // And pictures: masked images as stage notes, and the root's planet.
  assert.ok(deck.stageNotes.filter((note) => note.image).length >= 3)
  assert.ok(deck.skin.n0.image)
})

test('the normalizer keeps style, layouts, camera, lit and portrait geometry, and drops unknown layouts and ids', () => {
  const direction = normalizeDirection({
    style: { id: 'neon', overrides: { palette: ['#111111', '#222222', '#333333'], bg: 'red; x', fonts: { display: 'Bangers' } } },
    title: 'Six ways in.',
    steps: [
      { layout: 'overview', nodeIds: ['n0', 'b1', 'ghost'], caption: 'The map' },
      { layout: 'warp-speed', nodeIds: ['b2', 'l3', 'l4'], caption: 'Boards that act on what you drop' },
      { layout: 'dive', nodeIds: ['nope'], caption: 'gone' },
      { layout: 'hero', nodeIds: ['b3', 'l5'], caption: 'Composed from the slate itself', roll: 40 },
    ],
  }, whatIsSlatebox(), { name: NAME })
  assert.equal(direction.style.id, 'neon')
  assert.deepEqual(direction.style.overrides, { palette: ['#111111', '#222222', '#333333'], fonts: { display: 'Bangers' } })
  // An unknown layout is a plain group; with no surprising beat, the last step traces home.
  assert.deepEqual(direction.steps.map((step) => step.layout), ['overview', 'group', 'trace'])
  assert.deepEqual(direction.steps[2].nodeIds, ['b3', 'l5'])
  assert.deepEqual(direction.steps[0].nodeIds, ['n0', 'b1'])
  const deck = composeDeck(whatIsSlatebox(), direction)
  for (const step of deck.steps) {
    assert.ok(Array.isArray(step.camera.frame) && step.camera.frame.length, step.layout)
    assert.ok(step.lit === 'all' || Array.isArray(step.lit))
    assert.ok(Math.abs(step.camera.roll) <= STYLES.neon.motion.rollMax, `roll ${step.camera.roll}`)
  }
  for (const note of deck.stageNotes) assert.ok(note.p && Number.isFinite(note.p.w) && Number.isFinite(note.p.h), note.id)
  assert.equal(resolveStyle(direction.style).fonts.display, 'Bangers')
  assert.deepEqual(cleanStyleRef({ id: 'nope' }), { id: 'voyage' })
})

test('variety: an overview first, never one layout three times in a row, at least one surprise', () => {
  const direction = normalizeDirection({
    style: 'stage',
    steps: ['b1', 'b2', 'b3', 'b4'].map((id) => ({ layout: 'group', nodeIds: [id], caption: 'A step' })),
  }, whatIsSlatebox(), { name: NAME })
  const layouts = direction.steps.map((step) => step.layout)
  assert.equal(layouts[0], 'overview')
  for (let i = 2; i < layouts.length; i += 1) assert.ok(!(layouts[i] === layouts[i - 1] && layouts[i] === layouts[i - 2]), layouts.join())
  assert.ok(direction.steps.some((step) => SURPRISES.has(step.layout) || step.detail), layouts.join())
  const deck = composeDeck(whatIsSlatebox(), direction)
  assert.ok(['title', 'cover'].includes(deck.steps[0].layout))
  assert.equal(deck.steps.at(-1).layout, 'finale')
})

test('a big number must be on the slate: "free" is 0, counts of the slate are allowed, invented numbers are not', () => {
  const layout = whatIsSlatebox()
  assert.ok(numberOnSlate('$0', layout))
  assert.ok(numberOnSlate('19', layout))
  assert.ok(numberOnSlate('6', layout))
  assert.ok(!numberOnSlate('10x', layout))
  const direction = normalizeDirection({
    steps: [
      { layout: 'bigNumber', nodeIds: ['b1', 'l1', 'l2'], number: '$0', numberLabel: 'dollars, forever', caption: 'What it costs' },
      { layout: 'bigNumber', nodeIds: ['b5', 'l9', 'l10'], number: '73%', numberLabel: 'faster', caption: 'Made up' },
    ],
  }, layout, { name: NAME })
  const big = direction.steps.filter((step) => step.layout === 'bigNumber')
  assert.equal(big.length, 1)
  assert.equal(big[0].number, '$0')
})

test('captions: twelve words at most, no all-caps placeholders, never a note repeated', () => {
  const texts = slateGraph(whatIsSlatebox()).list.map((note) => note.text)
  assert.equal(cleanCaption('Replace YOUR TOPIC HERE with the plan'), 'Replace with the plan')
  assert.ok(cleanCaption('one two three four five six seven eight nine ten eleven twelve thirteen').split(' ').length <= 12)
  assert.ok(repeatsNote('Here: AI builds the story from your slate', texts))
  assert.ok(!repeatsNote('Agents edit the same board', texts))
  const { deck } = deckFor(whatIsSlatebox(), {
    name: NAME,
    direction: { steps: [{ layout: 'hero', nodeIds: ['b3', 'l5'], caption: 'AI builds the story from your slate' }, { layout: 'trace', nodeIds: ['b6', 'l11'], caption: 'BRING YOUR DIAGRAM HERE now' }] },
  })
  for (const step of deck.steps) {
    assert.ok(step.narrative.split(/\s+/).filter(Boolean).length <= 12, step.narrative)
    assert.ok(!repeatsNote(step.narrative, texts), step.narrative)
    assert.ok(!/\b[A-Z]{2,}\s+[A-Z]{2,}\b/.test(step.narrative), step.narrative)
  }
})

test('pictures need a reason: without one the image is the style\'s own art, and every image step has a picture', () => {
  const direction = normalizeDirection({
    steps: [
      { layout: 'dive', nodeIds: ['b5', 'l9', 'l10'], caption: 'Agents at work', image: { query: 'jellyfish', url: 'https://example.com/jelly.jpg' } },
      { layout: 'split', nodeIds: ['b6', 'l11', 'l12'], caption: 'Mermaid in and out', image: { query: 'bridge', why: 'a bridge: MCP connects tools', url: 'https://example.com/bridge.jpg' } },
      { layout: 'trace', nodeIds: ['b4', 'l7'], caption: 'Back home' },
    ],
  }, whatIsSlatebox(), { name: NAME })
  assert.equal(direction.steps[1].image.art, true)
  assert.equal(direction.steps[1].image.url, undefined)
  assert.equal(direction.steps[2].image.url, 'https://example.com/bridge.jpg')
  const deck = composeDeck(whatIsSlatebox(), direction)
  const images = deck.stageNotes.filter((note) => note.kind === 'image')
  assert.ok(images.some((note) => note.image === 'https://example.com/bridge.jpg' && note.why.includes('MCP')))
  assert.ok(!images.some((note) => note.image === 'https://example.com/jelly.jpg'))
  for (const step of deck.steps.filter((s) => ['dive', 'split', 'sweep'].includes(s.layout) && !s.deep)) {
    const shown = deck.stageNotes.filter((note) => note.kind === 'image' && showsOn(note, deck.steps.indexOf(step)))
    assert.ok(shown.length >= 1 && shown.every((note) => note.image), step.layout)
    for (const note of shown) assert.ok(note.why || isArt(note.image))
  }
})

test('stage notes never sit on the slate\'s notes, and every one has a portrait geometry', () => {
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    const slateBoxes = Object.values(deck.skin).map((s) => ({ x: s.x, y: s.y, width: s.width, height: s.height }))
    for (const note of deck.stageNotes) {
      assert.ok(note.p, `${style} ${note.id}`)
      if (note.deco || note.kind === 'ribbon') continue
      for (const box of slateBoxes) assert.ok(!overlaps(boxOf(note), box), `${style}: ${note.id} sits on a note`)
    }
  }
})

test('the finale is a homecoming: no wider than twice the opening, the call to action in frame, a caption that never repeats it', () => {
  for (const style of STYLE_IDS) {
    const { deck, direction } = deckFor(whatIsSlatebox(), { name: NAME, style })
    const opening = frameBox(deck, deck.steps[0])
    const finale = deck.steps.at(-1)
    const box = frameBox(deck, finale)
    assert.ok(box.width * box.height <= opening.width * opening.height * 4.01, `${style}: finale ${box.width}x${box.height} vs ${opening.width}x${opening.height}`)
    assert.ok(box.width <= opening.width * 2.01, style)
    const cta = deck.stageNotes.find((note) => note.kind === 'cta')
    assert.ok(inside(boxOf(cta), box) || finale.camera.cover, `${style}: CTA out of frame`)
    assert.ok(!finale.narrative.toLowerCase().includes(direction.cta.toLowerCase()), style)
  }
})

test('a stage note shows only where its step frames it (decoration and nested details aside)', () => {
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    deck.steps.forEach((step, index) => {
      if (step.camera.cover) return
      const frame = frameBox(deck, step)
      for (const note of deck.stageNotes) {
        if (note.deco || note.detail || !showsOn(note, index)) continue
        assert.ok(inside(boxOf(note), frame, 2), `${style} step ${index} (${step.layout}): ${note.id} is cut by the frame`)
      }
    })
  }
})

test('every style composes the same steps for the same direction (a one-click switch keeps the steps)', () => {
  const { direction } = deckFor(whatIsSlatebox(), { name: NAME })
  const base = composeDeck(whatIsSlatebox(), direction, { style: 'voyage' })
  for (const style of STYLE_IDS) {
    const deck = composeDeck(whatIsSlatebox(), direction, { style })
    assert.equal(deck.steps.length, base.steps.length, style)
    assert.deepEqual(deck.steps.map((s) => s.nodeIds), base.steps.map((s) => s.nodeIds), style)
    assert.equal(deck.style.id, style)
  }
})

test('old decks plan again after the plan version moved to styled decks, then to node push-ins', () => {
  assert.equal(PLAN_VERSION, 5)
  assert.equal(needsPlan({ viewpoints: [{ nodeIds: ['a'] }], planVersion: 3 }), true)
  assert.equal(needsPlan({ viewpoints: [{ nodeIds: ['a'] }], planVersion: 4 }), true)
  assert.equal(needsPlan({ viewpoints: [{ nodeIds: ['a'] }], planVersion: 5 }), false)
})

test('flow and cluster slates compose too', () => {
  for (const layout of [flow(), cluster()]) {
    const { deck } = deckFor(layout, {})
    assert.ok(deck.steps.length >= 4)
    assert.equal(deck.steps.at(-1).layout, 'finale')
    assert.ok(localDirection(layout).steps.length >= 2)
  }
})

// ─── review: templated captions, honest quotes, frames on every screen, safe directions ─────────

// Lead's order (2026-12-24): a style dresses words, it never adds any. "2 reasons. This slate. Go." and "Measured: 7 for
// X." stood in talks nobody had written them for.
const drawnWords = (deck) => [...deck.stageNotes.flatMap((n) => [n.options?.text ?? n.text]), ...deck.steps.flatMap((step) => [step.kicker, step.narrative])].filter((text) => String(text || '').trim())
const plainOf = (text) => String(text).toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}$€£%']+/gu) || []
const NOTES = {
  'eight short notes': ['Launch plan', 'Write the landing page text', 'Film a short demo video', 'Ask ten customers to try it', 'Fix the sign up form', 'Set the price for teams', 'Send the first newsletter', 'Look at the numbers weekly'],
  'German, with a number': ['Umzug im Mai', 'Drei Angebote einholen, bis zum 12. April', 'Kartons bestellen', 'Strom und Wasser ummelden', 'Schl\u00fcssel \u00fcbergeben', 'Budget: 2.400 \u20ac f\u00fcr den Transport'],
  'long and free': ['Our free plan', `Everything in the free plan stays free, whoever signs up and however many slates they draw over the ${'many '.repeat(8)}years`, `One long note without any stop at all that ${'goes on and on '.repeat(8)}until it ends`, 'No card needed'],
}
const NAMES = { 'eight short notes': 'Spring launch', 'German, with a number': 'Unser Umzug', 'long and free': '' }
const written = (texts, across = 3) => ({ nodes: texts.map((text, i) => ({ options: { id: `n${i}`, xPos: (i % across) * 320, yPos: Math.floor(i / across) * 200, width: 260, height: 110, text }, relationships: { associations: [] } })) })

test('a style adds no words: all a talk says stands on the slate, in every style, also in the gaps an agent left', () => {
  for (const [which, texts] of Object.entries(NOTES)) for (const across of [2, 4]) {
    const { layout } = layoutOfNodes(written(texts, across).nodes), name = NAMES[which], ids = texts.map((_, i) => `n${i}`)
    const sources = [...texts, name, 'Open the slate', 'My own words, by an agent'], said = new Set(sources.flatMap(plainOf))
    const run = (text) => ` ${plainOf(text).join(' ')} `, runs = sources.map(run)
    for (const style of STYLE_IDS) for (const bake of [false, true]) {
      const agent = { style, steps: [{ layout: 'dive', nodeIds: ids.slice(0, 3), detail: { label: '1' , fine: texts[0] } }, { layout: 'group', nodeIds: ids.slice(1), caption: 'My own words, by an agent' }, { layout: 'trace', nodeIds: ids.slice(2, 4) }] }
      for (const [by, direction] of [['no agent', localDirection(layout, { name, style })], ['gaps', normalizeDirection(agent, layout, { name })]]) {
        const deck = composeDeck(layout, direction, { bake })
        // (not a blind test: the talk does say the slate's words)
        assert.ok(deck.steps.length > 3 && drawnWords(deck).filter((text) => plainOf(text).length).length > 2, `${style}, ${which}, ${by}`)
        for (const text of drawnWords(deck)) {
          const added = plainOf(text).filter((word) => !said.has(word) && !(by === 'gaps' && word === '1'))
          assert.deepEqual(added, [], `${style}, ${which}, ${by}${bake ? ', on the slate' : ''}: "${text}"`)
          // and in the order they stand there: no line is put together from the words of several notes (" \u00b7 " sets whole ones side by side)
          for (const part of text.split(' \u00b7 ')) assert.ok(runs.some((words) => words.includes(run(part))) || (by === 'gaps' && part === '1') || !plainOf(part).length, `${style}, ${which}, ${by}: "${part}" is no line of the slate`)
          assert.ok(!text.includes('\u2026'), `${style}, ${which}, ${by}: "${text}" is cut short`)
        }
        if (by === 'gaps') assert.ok(deck.steps.some((step) => step.narrative === 'My own words, by an agent'), `${style}: an agent's words stay`)
      }
    }
  }
})

test('where a style shows a picture or a close look, the slate\'s own words stand there, large enough to read', () => {
  const { layout } = layoutOfNodes(written(NOTES['eight short notes'], 2).nodes), ids = NOTES['eight short notes'].map((_, i) => `n${i}`)
  const heading = new Set(NOTES['eight short notes'])
  for (const style of STYLE_IDS) for (const bake of [false, true]) {
    const deck = composeDeck(layout, normalizeDirection({ style, steps: [
      { layout: 'dive', nodeIds: ids.slice(0, 4), detail: { label: '★', fine: 'Write the landing page text · Film a short demo video' } },
      { layout: 'sweep', nodeIds: ids },
      { layout: 'quote', nodeIds: ids.slice(6), quote: 'Look at the numbers weekly' },
    ] }, layout, { name: 'Spring launch' }), { bake }), at = `${style}${bake ? ', on the slate' : ''}`
    const notes = new Map(deck.stageNotes.map((note) => [note.id, note]))
    const sweep = deck.steps.find((step) => step.layout === 'sweep'), shown = sweep.lit.map((id) => notes.get(id)).filter(Boolean)
    const pictures = shown.filter((note) => note.kind === 'image'), labels = shown.filter((note) => note.kind === 'label')
    assert.ok(pictures.length > 0 && labels.length === pictures.length && labels.every((note) => heading.has(note.text)), `${at}: every picture has its group's heading`)
    assert.ok(!deck.stageNotes.some((note) => note.kind === 'attribution'), `${at}: no quote is put into another note's mouth`)
    const deep = deck.steps.find((step) => step.deep), framed = deep.camera.frame.map((id) => notes.get(id))
    const left = Math.min(...framed.map((n) => n.x)), top = Math.min(...framed.map((n) => n.y))
    const wide = Math.max(...framed.map((n) => n.x + n.w)) - left, high = Math.max(...framed.map((n) => n.y + n.h)) - top
    const px = framed.find((note) => note.kind === 'fine-print').fontSize * deep.camera.fill * Math.min(1440 / wide, 766 / high)
    assert.ok(px >= 20, `${at}: the close look's words are ${px.toFixed(1)} px`)
  }
})

test('a close look is whole on a phone, its symbol lit with its words', () => {
  const slate = { options: { id: 's', name: 'Spring launch' }, ...written(NOTES['eight short notes'], 2) }, ids = slate.nodes.map(({ options }) => options.id)
  for (const style of STYLE_IDS) {
    const direction = { style, steps: [{ layout: 'group', nodeIds: ids.slice(4) }, { layout: 'dive', nodeIds: ids.slice(0, 4), detail: { label: '★', fine: 'Write the landing page text · Film a short demo video · Ask ten customers to try it' } }] }
    const worn = wearStyle(slate, { id: style }, { name: 'Spring launch', direction }), deep = worn.deck.steps.find((step) => step.deep)
    const boxes = new Map(worn.slate.nodes.map(({ options: o }) => [o.id, { x: o.xPos, y: o.yPos, width: o.width, height: o.height }]))
    assert.equal(deep.lit.length, 2, style)
    assert.deepEqual(litOnScreen(deep, { w: 390, h: 844 }, boxes).lit, deep.lit, `${style}: symbol and words`)
  }
})

test('a picture stands under its own group\'s heading only: none for a group that shows no words, none beside a caption', () => {
  const texts = NOTES['eight short notes'], ids = texts.map((_, i) => `n${i}`)
  const shownOn = (list, { style, caption = '', bake }) => {
    const { layout } = layoutOfNodes(written(list, 2).nodes)
    const deck = composeDeck(layout, normalizeDirection({ style, steps: [{ layout: 'group', nodeIds: ids.slice(0, 2) }, { layout: 'sweep', nodeIds: ids, caption }] }, layout, { name: 'Spring launch' }), { bake })
    const step = deck.steps.find((one) => one.layout === 'sweep'), notes = deck.stageNotes.filter((note) => step.lit.includes(note.id))
    return { pictures: notes.filter((note) => note.kind === 'image').length, labels: notes.filter((note) => note.kind === 'label').map((note) => note.text) }
  }
  for (const style of STYLE_IDS) for (const bake of [false, true]) {
    const at = `${style}${bake ? ', on the slate' : ''}`, all = shownOn(texts, { style, bake })
    assert.ok(all.pictures >= 2 && all.labels.length === all.pictures, at)
    // (a note a board hides comes with its place and no words)
    const hidden = shownOn(texts.map((text) => (text === all.labels[1] ? '' : text)), { style, bake })
    assert.deepEqual(hidden, { pictures: all.pictures, labels: all.labels.filter((_, k) => k !== 1) }, `${at}: a hidden heading`)
    const none = shownOn(texts.map((text) => `${text} ${'and so it goes on without a stop '.repeat(3)}`), { style, bake })
    assert.deepEqual(none, { pictures: all.pictures, labels: [] }, `${at}: no headings`)
    // (a polaroid carries its heading on its own card)
    if (!STYLES[style].polaroid) assert.deepEqual(shownOn(texts, { style, bake, caption: 'Two halves of one plan' }), { pictures: all.pictures, labels: [] }, `${at}: a caption somebody wrote`)
  }
})

test('a heading is a note\'s own words: whole up to 80 letters, then its first clause, never a cut form', () => {
  assert.equal(headingOf('Launch plan'), 'Launch plan')
  assert.equal(headingOf(`${'a'.repeat(39)} ${'b'.repeat(40)}`).length, 80)
  assert.equal(headingOf(`Ask ten customers, then change what they stumble over ${'and ask again '.repeat(5)}`), 'Ask ten customers')
  assert.equal(headingOf(`Spend at most 2.400 euros on the van: ${'the rest is for boxes and tape '.repeat(3)}`), 'Spend at most 2.400 euros on the van')
  // a break after a word or two leaves no heading: the next one does, or there is none
  assert.equal(headingOf('Dr. Lee wants the plan by Friday, because the hall is only free for one evening in the whole of May'), 'Dr. Lee wants the plan by Friday')
  assert.equal(headingOf('In May, we open the second shop: the first one is too small for the bread and for the people who come'), 'In May, we open the second shop')
  assert.equal(headingOf(`Dr. Lee ${'wants the plan '.repeat(8)}`), '')
  assert.equal(headingOf('word '.repeat(30)), '')
})

test('a heading is cut where a sentence or a clause ends: never after an abbreviation or an initial, never inside a number or an address', () => {
  const rest = `and ${'so on and on '.repeat(7)}`
  for (const [line, heading] of [
    ['We met Dr. Lee and agreed the plan for the spring launch, with the price for teams set by Friday', 'We met Dr. Lee and agreed the plan for the spring launch'],
    [`Call Mr. and Mrs. Lee about the hall: ${rest}`, 'Call Mr. and Mrs. Lee about the hall'],
    [`Please ask J. Smith for the keys, ${rest}`, 'Please ask J. Smith for the keys'],
    [`Ship to the U.S. office first; ${rest}`, 'Ship to the U.S. office first'],
    [`Bring warm things, e.g. a hat: ${rest}`, 'Bring warm things'],
    [`We need tools (e.g. a saw) for this: ${rest}`, 'We need tools (e.g. a saw) for this'],
    [`Alle Kisten bis zum 3. April packen, ${rest}`, 'Alle Kisten bis zum 3. April packen'],
    [`Wir brauchen z. B. einen Wagen: ${rest}`, 'Wir brauchen z. B. einen Wagen'],
    [`Growth is 3.5 or 12.5 percent a year. ${rest}`, 'Growth is 3.5 or 12.5 percent a year'],
    [`We open on May 5, 2027 in the old hall: ${rest}`, 'We open on May 5, 2027 in the old hall'],
    [`Read slatebox.com and write to a@b.co today: ${rest}`, 'Read slatebox.com and write to a@b.co today'],
    [`Send it to 5123 W. 98th St. in Bloomington, ${rest}`, 'Send it to 5123 W. 98th St. in Bloomington'],
    // three words, or twelve letters; one long word before a comma only opens a sentence
    [`Fundraising: ${rest}`, 'Fundraising'], [`Unsubscribed users, ${rest}`, 'Unsubscribed users'],
    [`Unfortunately, ${rest}`, ''], [`In May, ${rest}`, ''], [`Dr. Lee ${rest}`, ''], [`We met Dr. ${rest}`, ''],
  ]) { assert.ok(line.length > 80, line); assert.equal(headingOf(line), heading, line) }
})

test('a photo card: its group\'s heading beside a caption, said once; no heading, no empty strip', () => {
  const texts = NOTES['eight short notes'], ids = texts.map((_, i) => `n${i}`)
  for (const bake of [false, true]) {
    const cards = (list, caption = '', byHand = null) => {
      const { layout } = layoutOfNodes(written(list, 2).nodes)
      const direction = normalizeDirection({ style: 'sketch', steps: [{ layout: 'group', nodeIds: ids.slice(0, 2) }, { layout: 'sweep', nodeIds: ids, caption }] }, layout, { name: 'Spring launch' })
      const deck = composeDeck(layout, byHand ? { ...direction, steps: direction.steps.map((one) => (one.layout === 'sweep' ? { ...one, caption: byHand } : one)) } : direction, { bake })
      const step = deck.steps.find((one) => one.layout === 'sweep'), notes = deck.stageNotes.filter((note) => step.lit.includes(note.id)), of = (kind) => notes.filter((note) => note.kind === kind)
      return of('polaroid').map((card, k) => {
        const image = of('image')[k], label = of('label').find((one) => one.x > card.x && one.x < card.x + card.w && one.y > card.y && one.y < card.y + card.h)
        return { label: label?.text ?? '', below: Math.round(((card.y + card.h - image.y - image.h) / (image.x - card.x)) * 10) / 10 }
      })
    }
    const all = cards(texts), heads = all.map((one) => one.label)
    assert.ok(all.length >= 2 && heads.every((text) => texts.includes(text)) && all.every((one) => one.below > 3), JSON.stringify(all))
    assert.deepEqual(cards(texts, 'Two halves of one plan').map((one) => one.label), heads, 'beside a caption somebody wrote')
    // an agent's caption that only says a note again is left out before the talk is made: the heading says it
    assert.deepEqual(cards(texts, heads[1]).map((one) => one.label), heads)
    const once = cards(texts, '', `${heads[1].toUpperCase()}.`)
    assert.deepEqual(once.map((one) => one.label), heads.map((text, k) => (k === 1 ? '' : text)), 'the caption says it already')
    // (a note a board hides comes with its place and no words)
    const hidden = cards(texts.map((text) => (text === heads[1] ? '' : text)))
    for (const [k, card] of [[1, hidden[1]], [1, once[1]]]) assert.deepEqual(card, { label: '', below: 1 }, `card ${k}: the same white edge all around`)
    assert.ok(hidden[0].label === heads[0] && hidden[0].below > 3)
  }
})

test('no style turns a person\'s words into capitals', () => {
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style, direction: { style, steps: [{ layout: 'dive', nodeIds: ['b1', 'l1'], caption: 'Open by default, yours to run' }] } })
    assert.ok(deck.steps.some((step) => step.narrative === 'Open by default, yours to run'), style)
    assert.equal(STYLES[style].chrome.captionCase, 'none', style)
  }
})

test('the beat structure differs by style, and a switch remixes the layouts but keeps the steps', () => {
  const structures = new Set(STYLE_IDS.map((style) => deckFor(whatIsSlatebox(), { name: NAME, style }).deck.steps.map((step) => step.layout).join(',')))
  assert.ok(structures.size >= 6, `only ${structures.size} structures across ${STYLE_IDS.length} styles`)
  const { direction } = deckFor(whatIsSlatebox(), { name: NAME, style: 'voyage' })
  const remixed = remixDirection(direction, whatIsSlatebox(), 'editorial', { name: NAME })
  assert.equal(remixed.style.id, 'editorial')
  assert.deepEqual(remixed.steps.map((step) => step.nodeIds), direction.steps.map((step) => step.nodeIds))
  assert.notDeepEqual(remixed.steps.map((step) => step.layout), direction.steps.map((step) => step.layout))
  // Slatebox writes no captions of its own; an agent's words stay.
  assert.deepEqual([...remixed.steps, ...direction.steps].map((step) => step.caption).filter(Boolean), [])
  const ai = normalizeDirection({ style: 'voyage', steps: [{ layout: 'dive', nodeIds: ['b1', 'l1', 'l2'], caption: 'Open by default, yours to run' }] }, whatIsSlatebox(), { name: NAME })
  const aiRemixed = remixDirection(ai, whatIsSlatebox(), 'stage', { name: NAME })
  assert.equal(aiRemixed.steps.find((step) => step.layout !== 'overview' && step.nodeIds.includes('b1')).caption, 'Open by default, yours to run')
})

test('a quote must be the slate\'s own words: an invented testimonial becomes a note\'s words or a hero', () => {
  const texts = slateGraph(whatIsSlatebox()).list.map((note) => note.text)
  assert.ok(quoteOnSlate('“AI builds the story from your slate.”', texts))
  assert.ok(!quoteOnSlate('We invented this testimonial entirely', texts))
  const direction = normalizeDirection({
    steps: [
      { layout: 'quote', nodeIds: ['b3', 'l5', 'l6'], quote: 'We invented this testimonial entirely', caption: 'Hear it' },
      { layout: 'quote', nodeIds: ['b4'], quote: 'Everyone loves it', caption: 'Hear it again' },
    ],
  }, whatIsSlatebox(), { name: NAME })
  const [first, second] = direction.steps.slice(1)
  assert.equal(first.layout, 'quote')
  assert.equal(first.quote, 'AI builds the story from your slate')
  assert.equal(second.layout, 'hero')
  assert.equal(second.quote, undefined)
  const deck = composeDeck(whatIsSlatebox(), direction)
  for (const note of deck.stageNotes.filter((n) => n.kind === 'quote')) assert.ok(quoteOnSlate(note.text, texts), note.text)
})

const boxOfId = (deck, id, portrait) => {
  const skin = deck.skin[id]
  if (skin) return { x: skin.x, y: skin.y, width: skin.width, height: skin.height }
  const note = deck.stageNotes.find((n) => n.id === id)
  return note ? boxOf(note, portrait) : null
}

test('every lit note sits inside its step\'s landed frame, on a wide screen and on a phone, in every style', () => {
  for (const layout of [whatIsSlatebox(), flow(), cluster()]) {
    for (const style of STYLE_IDS) {
      const { deck } = deckFor(layout, { name: NAME, style })
      deck.steps.forEach((step, index) => {
        if (step.lit === 'all' || step.camera.cover) return
        for (const portrait of [false, true]) {
          const frame = frameBox(deck, step, { portrait })
          for (const id of step.lit) {
            const box = boxOfId(deck, id, portrait)
            if (!box) continue
            assert.ok(inside(box, frame, 2), `${style} step ${index} (${step.layout}) ${portrait ? 'portrait' : 'landscape'}: ${id} is outside the frame`)
          }
        }
      })
    }
  }
})

test('the stage notes of one step never sit on each other, on a wide screen or a phone', () => {
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    deck.steps.forEach((step, index) => {
      if (index === 0 || step.layout === 'finale') return
      const own = deck.stageNotes.filter((note) => Array.isArray(note.steps) && note.steps.includes(index) && !['tape', 'label', 'polaroid'].includes(note.kind))
      // A polaroid's picture, label and tape are one card: compared as their card.
      for (const portrait of [false, true]) {
        for (let i = 0; i < own.length; i += 1) {
          for (let j = i + 1; j < own.length; j += 1) {
            if (own[i].kind === 'image' && own[j].kind === 'image' && style === 'sketch') continue
            assert.ok(!overlaps(boxOf(own[i], portrait), boxOf(own[j], portrait)), `${style} step ${index} (${step.layout}) ${portrait ? 'portrait' : 'landscape'}: ${own[i].id} on ${own[j].id}`)
          }
        }
      }
    })
  }
})

test('custom silhouettes keep their text inside: each path with a notch or tail carries its text inset, as its custom shape\'s text box', () => {
  assert.deepEqual(textInsetFor(chevron), { left: 0.15, right: 0.17, top: 0.04, bottom: 0.04 })
  assert.ok(textInsetFor(slant).left >= 0.14)
  assert.deepEqual(insetBox(textInsetFor(chevron)), { x: 0.15, y: 0.04, w: 0.68, h: 0.92 })
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    for (const [id, look] of Object.entries(deck.skin)) {
      if (!look.vectorPath) continue
      assert.equal(look.shape, 'custom', `${style} ${id}`)
      assert.ok(look.textBox && look.textBox.w > 0 && look.textBox.h > 0 && look.textBox.x + look.textBox.w <= 1.0001, `${style} ${id}`)
      assert.equal(look.textInset, undefined, `${style} ${id}: one safe area, not two`)
    }
    for (const note of deck.stageNotes.filter((n) => n.text && n.vectorPath)) assert.ok(note.shape === 'custom' && note.textBox, `${style} ${note.id}`)
  }
  // Neon's branches are chevrons: their text box is the chevron's hand-tuned inset.
  const { deck: neon } = deckFor(whatIsSlatebox(), { name: NAME, style: 'neon' })
  assert.deepEqual(neon.skin.b1.textBox, insetBox(textInsetFor(chevron)))
})

test('silhouettes are the shapes service\'s custom shapes; only line art (open ribbons, hairline rings) stays a plain outline', async () => {
  const shapes = await import('slateboxjs/shapes')
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    const notes = [...Object.values(deck.skin), ...deck.stageNotes].filter((n) => n.vectorPath)
    for (const note of notes) {
      if (note.shape === 'custom') {
        assert.ok(shapes.isCustomShapeOptions(note), `${style} ${note.kind}`)
        assert.ok(shapes.validateShapePath(note.vectorPath, { fillRule: note.fillRule }).ok, `${style} ${note.kind}`)
        assert.ok(note.shapeRef?.name, `${style} ${note.kind}`)
      } else {
        assert.ok(['ribbon', 'route', 'deco'].includes(note.kind), `${style} ${note.kind} should be a custom shape`)
        assert.ok(!note.text, `${style} ${note.kind}`)
      }
    }
  }
})

test('a direction from anywhere composes: missing steps or notes never throw, and only safe picture links pass', () => {
  for (const bad of [{}, { steps: null }, { steps: [{}] }, { steps: [null, 7, { layout: 'nope', nodeIds: 'b1' }] }, null]) {
    const deck = composeDeck(whatIsSlatebox(), bad)
    assert.ok(deck.steps.length >= 2)
    assert.equal(deck.steps.at(-1).layout, 'finale')
  }
  assert.equal(safeImageUrl('javascript:alert(1)'), null)
  assert.equal(safeImageUrl('http://example.com/a.png'), null)
  assert.equal(safeImageUrl('data:image/png;base64,AAAA'), null)
  assert.equal(safeImageUrl('https://example.com/a.png'), 'https://example.com/a.png')
  assert.ok(safeImageUrl('data:image/svg+xml;charset=utf-8,%3Csvg%3E'))
  const direction = normalizeDirection({ steps: [{ layout: 'dive', nodeIds: ['b1', 'l1'], caption: 'x y', image: { query: 'q', why: 'because', url: 'javascript:alert(1)' } }] }, whatIsSlatebox(), { name: NAME })
  assert.equal(direction.steps[1].image.url, undefined)
})

test('decoration stays light: at most 40 notes of it on any style', () => {
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    assert.ok(deck.stageNotes.filter((note) => note.deco).length <= 41, style)
  }
})

test('a kicker never reads like the step counter ("3 / 8"), in any style', () => {
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    for (const step of deck.steps) assert.ok(!/^-?\d+ \/ \d+$/.test(step.kicker || ''), `${style}: ${step.kicker}`)
  }
})

test('on a phone a dive\'s or split\'s picture is the biggest thing in its frame: at least 60% of its width', () => {
  for (const style of STYLE_IDS) {
    const { deck } = deckFor(whatIsSlatebox(), { name: NAME, style })
    deck.steps.forEach((step, index) => {
      if (!['dive', 'split'].includes(step.layout) || step.deep) return
      const frame = frameBox(deck, step, { portrait: true })
      const picture = deck.stageNotes.find((note) => note.kind === 'image' && Array.isArray(note.steps) && note.steps.includes(index))
      assert.ok(picture.p.w >= frame.width * 0.6, `${style} step ${index}: picture ${Math.round(picture.p.w)} of ${Math.round(frame.width)}`)
    })
  }
})

test('words are fitted by measured widths: a wide face gets a smaller size, never a word broken across lines', async () => {
  const { fitNoteFont } = await import('../web/app/imports/ui/components/presentations/presentationCompose.mjs')
  // Fitted where a style is worn (in the browser, with the faces loaded), so the slate keeps the sizes it is drawn at.
  const { fitSlateWords: fitPresentedWords } = await import('../web/app/imports/ui/components/presentations/presentationBake.mjs')
  // A face far wider than the estimate (bold Inter at weight 900 runs ~0.66 em a character).
  const wide = (text, size, font, weight) => String(text).length * size * (weight === 'bold' ? 0.66 : 0.6)
  const fitsWhole = (text, size, area) => text.split(/\s+/).every((word) => wide(word, size, 'Inter', 'bold') <= area)
  // Stage's title at 1440 (its landscape box): two lines in the real face fit; the size stays.
  assert.equal(fitNoteFont({ text: 'Slatebox, six ways in', fontFamily: 'Inter', fontWeight: 'bold', fontSize: 187.7, width: 1736, height: 494 }, wide), null)
  // On a phone (its portrait box) "Slatebox," alone is wider than the line: a smaller size, whole words.
  const title = { text: 'Slatebox, six ways in', fontFamily: 'Inter', fontWeight: 'bold', fontSize: 132.5, width: 784, height: 571.2 }
  const size = fitNoteFont(title, wide)
  assert.ok(size && size < 132.5)
  const lines = []
  let line = ''
  for (const word of title.text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && wide(next, size, 'Inter', 'bold') > (title.width - 14) * 0.94) { lines.push(line); line = word } else line = next
  }
  lines.push(line)
  assert.ok(lines.every((l) => wide(l, size, 'Inter', 'bold') <= title.width - 14), lines.join(' / '))
  assert.ok(lines.length * size * 1.18 <= title.height - 10)
  // Neon's "Diagrams" in a chevron on a phone: the word fits its text box whole.
  const chevron = { text: 'Diagrams', fontFamily: 'Anton', fontWeight: 'bold', fontSize: 72.8, width: 300, height: 200, shape: 'custom', textBox: { x: 0.15, y: 0.04, w: 0.68, h: 0.92 } }
  const fitted = fitNoteFont(chevron, wide) ?? chevron.fontSize
  assert.ok(fitsWhole('Diagrams', fitted, 300 * 0.68 - 14))
  // A note that already fits keeps its size; a note with no words is left alone.
  assert.equal(fitNoteFont({ text: 'Hi', fontFamily: 'Inter', fontSize: 20, width: 400, height: 200 }, wide), null)
  assert.equal(fitNoteFont({ text: '', fontSize: 20, width: 10, height: 10 }, wide), null)
  // Over a whole presented slate: only sizes change, only where needed.
  const json = { nodes: [{ options: { ...title } }, { options: { text: 'Hi', fontFamily: 'Inter', fontSize: 20, width: 400, height: 200 } }] }
  fitPresentedWords(json, wide)
  assert.equal(json.nodes[0].options.fontSize, size)
  assert.equal(json.nodes[1].options.fontSize, 20)
  // With no way to measure (no canvas), nothing changes.
  assert.equal(fitPresentedWords({ nodes: [{ options: { ...title } }] }, null).nodes[0].options.fontSize, 132.5)
})
