// A deck on the server: its pictures are searched for, else generated, else drawn from the style
// (no credits, no key, no network all still end in a finished deck); a one-click style switch
// composes the same direction again with no AI; the share card is the deck's title in its style;
// a live session carries the look to followers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONNECTOR_KEYS, NODE_KEYS } from 'slateboxjs/operations'
import {
  DECK_TIME_LIMIT_MS, MAX_DECK_GENERATIONS, deckRecord, imageEstimateMicros, liveDeckLook, ogCardSvg, pictureTime, playerSlate, playerSlateCopy, PLAYER_WORDS, shortenedWords,
  resolveDirectionImages, sanitizeDirectionShape, styleChange, withLanes,
} from '../web/app/server/methods/presentationDeck.mjs'
import { carryImages, deckFor, normalizeDirection, composeDeck, pendingImages, showsOn } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { STYLES } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { isArt } from '../web/app/imports/ui/components/presentations/presentationArt.mjs'
import { readDeck } from '../web/app/server/methods/live-presentation.mjs'
import { slateOfLayout, whatIsSlatebox } from './presentation-fixtures.mjs'

const NAME = 'What is Slatebox'
const aiDirection = () => normalizeDirection({
  style: 'neon', title: 'Six ways in.', kicker: 'What is Slatebox?', cta: 'Open the slate',
  cover: { query: 'neon city night', why: 'the energy of a launch' },
  steps: [
    { layout: 'overview', nodeIds: ['n0'], caption: 'The whole map.' },
    { layout: 'dive', nodeIds: ['b5', 'l9', 'l10'], caption: 'Your agents edit the board too.', image: { query: 'bridge at night', prompt: 'a glowing bridge', why: 'MCP is a bridge between tools', mask: 'hexagon' }, detail: { label: 'MCP', fine: 'Claude · ChatGPT · your scripts' } },
    { layout: 'sweep', nodeIds: ['b1', 'l1', 'l2', 'b2', 'l3', 'l4'], caption: 'Free to run, smart by default.', images: [{ query: 'open door', why: 'open source: the door is open' }, { query: 'lego bricks', why: 'components snap together' }] },
    { layout: 'trace', nodeIds: ['b6', 'l11', 'l12'], caption: 'Bring a diagram, leave with a slate.' },
  ],
}, whatIsSlatebox(), { name: NAME })

test('pictures: search first, then generation, then the style\'s own art; nothing throws', async () => {
  const calls = []
  const { direction: searched } = await resolveDirectionImages(aiDirection(), {
    search: async (query) => { calls.push(['search', query]); return query.includes('bridge') ? { items: [{ link: 'http://insecure.example/x.jpg' }, { link: 'https://images.example/bridge.jpg' }] } : { items: [] } },
    generate: async (prompt) => { calls.push(['generate', prompt]); return prompt.includes('door') ? ['https://cdn.example/door.png'] : [{ error: true, message: 'no credits' }] },
  })
  assert.equal(searched.steps[1].image.url, 'https://images.example/bridge.jpg')
  assert.equal(searched.steps[1].image.source, 'search')
  assert.equal(searched.steps[2].images[0].url, 'https://cdn.example/door.png')
  assert.equal(searched.steps[2].images[0].source, 'generated')
  assert.equal(searched.steps[2].images[1].url, undefined)
  assert.ok(calls.some(([kind]) => kind === 'generate'))
})

test('every image provider failing still gives a finished deck: art wherever a picture was asked for', async () => {
  const { direction: failing } = await resolveDirectionImages(aiDirection(), {
    search: async () => { throw new Error('Picture search is not set up on this server.') },
    generate: async () => { throw new Error('Register to generate pictures.') },
  })
  const { direction: slow } = await resolveDirectionImages(aiDirection(), { search: () => new Promise(() => {}), generate: () => new Promise(() => {}), timeLimitMs: 50 })
  for (const direction of [failing, slow]) {
    const deck = composeDeck(whatIsSlatebox(), direction)
    deck.steps.forEach((step, index) => {
      if (!['dive', 'split', 'sweep'].includes(step.layout) || step.deep) return
      const pictures = deck.stageNotes.filter((note) => note.kind === 'image' && showsOn(note, index))
      assert.ok(pictures.length >= 1, step.layout)
      assert.ok(pictures.every((note) => isArt(note.image)), step.layout)
    })
  }
})

test('a style switch remixes the same steps: no AI, the steps (and the deep zoom) and their words kept', () => {
  const record = deckRecord({ layout: whatIsSlatebox(), direction: aiDirection(), name: NAME })
  const row = { presentationData: JSON.stringify(whatIsSlatebox()), direction: record.direction, viewpoints: record.viewpoints }
  let asked = 0
  const ai = () => { asked += 1 }
  for (const style of Object.keys(STYLES)) {
    const change = styleChange(row, { id: style })
    assert.equal(change.style.id, style)
    assert.equal(change.viewpoints.length, record.viewpoints.length)
    // The words are kept; only a full-bleed finale drops its caption (its bookend carries the words).
    assert.deepEqual(change.viewpoints.slice(0, -1).map((step) => step.narrative), record.viewpoints.slice(0, -1).map((step) => step.narrative))
    assert.ok(['', record.direction.closing].includes(change.viewpoints.at(-1).narrative), style)
    assert.deepEqual(change.viewpoints.map((step) => step.nodeIds), record.viewpoints.map((step) => step.nodeIds))
  }
  assert.equal(asked, 0, String(ai))
  assert.equal(styleChange({ presentationData: '{}' }, 'voyage'), null)
})

test('a workshop\'s lanes open the deck, in their order, and their notes leave the other steps', () => {
  const scenes = [{ nodeIds: ['b3', 'l5', 'l6'], label: 'Presentations', narrative: 'How a deck is made' }, { nodeIds: ['b1', 'l1', 'l2'], label: 'Free', narrative: 'Why it is free' }]
  const directed = withLanes(aiDirection(), scenes, whatIsSlatebox())
  assert.equal(directed.steps[0].layout, 'overview')
  assert.deepEqual(directed.steps.slice(1, 3).map((step) => step.nodeIds[0]), ['b3', 'b1'])
  assert.ok(directed.steps.slice(3).every((step) => !step.nodeIds.includes('b1') && !step.nodeIds.includes('l1')))
})

test('the share card is the deck\'s title in its style', () => {
  const direction = aiDirection()
  const svg = ogCardSvg({ direction, style: { id: 'neon' } })
  assert.ok(svg.includes(STYLES.neon.bg))
  assert.ok(svg.includes('Six ways in.'))
  assert.ok(svg.startsWith('<svg'))
  const voyage = ogCardSvg({ direction, style: { id: 'voyage' } })
  assert.ok(voyage.includes(STYLES.voyage.bg))
})

test('the style survives the live session: the deck a follower gets carries its look', () => {
  const record = deckRecord({ layout: whatIsSlatebox(), direction: aiDirection(), name: NAME })
  const sent = { name: 'Six ways in.', viewpoints: record.viewpoints.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration })), style: record.style, direction: record.direction }
  const kept = readDeck(sent)
  assert.equal(kept.style.id, 'neon')
  assert.equal(kept.direction.title, 'Six ways in.')
  assert.equal(kept.viewpoints.length, record.viewpoints.length)
  assert.deepEqual(liveDeckLook({ style: 'nope' }), {})
  // Restated (3D on by default, 2026-12-25): with no look of its own it plays on the live canvas, and says no more than that
  const huge = { style: { id: 'calm' }, direction: { steps: [], filler: 'x'.repeat(70_000) } }
  assert.deepEqual([liveDeckLook(huge), liveDeckLook(huge, { solids: false })], [{ stage: true }, {}])
})

test('pictures fit in what is left of the deck\'s time: the presenter still has its plan within 33 s', () => {
  assert.ok(DECK_TIME_LIMIT_MS < 33_000)
  assert.equal(pictureTime(0), 7000)
  // the deck's 32 s: a plan back at 28 s leaves the pictures 3.7 s; one back at 31.5 s leaves none
  assert.ok(pictureTime(28_000) > 0 && pictureTime(28_000) <= 3700)
  assert.equal(pictureTime(31_500), 0)
})

test('agents read a deck and restyle it in one call: same steps, no AI, saved', async () => {
  const { presentationsGet, presentationsSetStyle } = await import('../web/app/server/actions/presentations.mjs')
  const record = deckRecord({ layout: whatIsSlatebox(), direction: aiDirection(), name: NAME })
  const row = { _id: 'p1', version: 2, name: 'Six ways in.', presentationData: JSON.stringify(whatIsSlatebox()), ...record }
  const saved = []
  // The slate the deck presents: a restyle wears the style on it (the slate IS the presentation), through the save core.
  const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
  const { memoryMongo } = await import('./memory-mongo.mjs')
  const slates = memoryMongo()
  const saveCore = createSlateSaveCore({ slates, events: memoryMongo(), now: () => 1000 })
  const slate = { _id: 's1', shareId: 'abc', userId: 'u1', ...slateOfLayout(whatIsSlatebox(), NAME) }
  await saveCore.create({ row: slate, actor: { kind: 'person', userId: 'u1' }, source: 'create' })
  const deps = { saveCore, latestPresentation: async (shareId, userId) => (shareId === 'abc' && userId === 'u1' ? row : null), savePresentation: async (id, set) => { saved.push([id, set]) } }
  const principal = { kind: 'agent', userId: 'u1' }
  const read = await presentationsGet.handler(principal, { shareId: 'abc' }, { deps })
  assert.equal(read.style, 'neon')
  assert.equal(read.steps.length, record.viewpoints.length)
  assert.equal(read.steps[0].layout, 'title')
  const styled = await presentationsSetStyle.handler(principal, { shareId: 'abc', style: 'sketch', palette: ['#ff0000', '#00ff00', '#0000ff'] }, { deps, resource: await slates.findOne({ _id: 's1' }) })
  assert.equal(styled.style, 'sketch')
  // The same steps (notes, order, the deep zoom); the layouts are the new style's own beats.
  assert.equal(styled.steps.length, read.steps.length)
  assert.deepEqual(styled.steps.map((step) => step.caption), read.steps.map((step) => step.caption))
  assert.equal(saved[0][0], 'p1')
  assert.deepEqual(saved[0][1].style, { id: 'sketch', overrides: { palette: ['#ff0000', '#00ff00', '#0000ff'] } })
  await assert.rejects(presentationsGet.handler(principal, { shareId: 'none' }, { deps }), /no presentation yet/)
})

test('a reader plays the deck the web plays: each step names its notes and what the camera frames', async () => {
  const { presentationsGet, presentationsSetStyle } = await import('../web/app/server/actions/presentations.mjs')
  const record = deckRecord({ layout: whatIsSlatebox(), direction: aiDirection(), name: NAME })
  const row = { _id: 'p1', version: 2, userId: 'u1', name: 'Six ways in.', ...record }
  const slate = { _id: 's1', shareId: 'abc', userId: 'u1', ...slateOfLayout(whatIsSlatebox(), NAME) }
  const deps = { latestPresentation: async (shareId, userId) => (shareId === 'abc' && userId === 'u1' ? row : null) }
  const principal = { kind: 'agent', userId: 'u1' }
  const read = await presentationsGet.handler(principal, { shareId: 'abc' }, { deps, resource: slate })
  assert.equal(read.steps.length, record.viewpoints.length)
  const ids = new Set(slate.nodes.map((node) => node.options.id))
  read.steps.forEach((step, index) => {
    assert.deepEqual(step.nodeIds, record.viewpoints[index].nodeIds.map(String))
    assert.equal(step.notes, step.nodeIds.length)
    assert.ok(step.nodeIds.every((id) => ids.has(id)), `step ${index} names notes on the slate`)
    // A deck that wears no style frames its notes where they are on the slate now.
    assert.ok(step.box && step.box.width > 0 && step.box.height > 0, `step ${index} frames something`)
    assert.ok(step.fill > 0 && step.fill <= 1)
    assert.ok(Number.isInteger(step.duration) && step.duration > 0)
    assert.deepEqual(step.hide, [])
  })
  // The dive frames only its three notes: a smaller box than the overview's.
  const dive = read.steps.find((step) => step.layout === 'dive' || step.nodeIds.join() === 'b5,l9,l10')
  const overview = read.steps.find((step) => step.layout === 'overview')
  assert.ok(dive.box.width * dive.box.height < overview.box.width * overview.box.height)
  // Moved notes are framed where they are now.
  const moved = { ...slate, nodes: slate.nodes.map((node) => (['b5', 'l9', 'l10'].includes(node.options.id) ? { ...node, options: { ...node.options, xPos: node.options.xPos + 5000 } } : node)) }
  const again = await presentationsGet.handler(principal, { shareId: 'abc' }, { deps, resource: moved })
  const diveAgain = again.steps[read.steps.indexOf(dive)]
  assert.equal(Math.round(diveAgain.box.x - dive.box.x), 5000)
  // Without the slate (an older caller) the steps still name their notes; the camera is the player's.
  const bare = await presentationsGet.handler(principal, { shareId: 'abc' }, { deps })
  assert.deepEqual(bare.steps.map((step) => step.nodeIds), read.steps.map((step) => step.nodeIds))
  assert.ok(bare.steps.every((step) => step.box === null))

  // A worn style's deck: the boxes are the saved deck's, and a step hides the other steps' cards.
  const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
  const { memoryMongo } = await import('./memory-mongo.mjs')
  const slates = memoryMongo()
  const saveCore = createSlateSaveCore({ slates, events: memoryMongo(), now: () => 1000 })
  await saveCore.create({ row: slate, actor: { kind: 'person', userId: 'u1' }, source: 'create' })
  const saved = []
  const styledDeps = { ...deps, saveCore, savePresentation: async (id, set) => { saved.push([id, set]) } }
  const styled = await presentationsSetStyle.handler(principal, { shareId: 'abc', style: 'sketch' }, { deps: styledDeps, resource: await slates.findOne({ _id: 's1' }) })
  const baked = saved[0][1].deck
  assert.equal(styled.steps.length, baked.steps.length)
  styled.steps.forEach((step, index) => {
    assert.deepEqual(step.box, baked.steps[index].box)
    assert.equal(step.fill, baked.steps[index].camera.fill)
    assert.deepEqual(step.hide, baked.steps[index].hide)
  })
  assert.ok(styled.steps.some((step) => step.hide.length > 0), 'a style\'s card shows on its own step only')
})

test('a reader with no deck of their own plays the slate\'s published one, when an editor of the slate made it', async () => {
  const { presentationsGet } = await import('../web/app/server/actions/presentations.mjs')
  const record = deckRecord({ layout: whatIsSlatebox(), direction: aiDirection(), name: NAME })
  const slate = { _id: 's1', shareId: 'abc', userId: 'owner', ...slateOfLayout(whatIsSlatebox(), NAME) }
  const reader = { kind: 'agent', userId: 'reader' }
  const published = (userId) => ({ _id: `pub-${userId}`, version: 1, userId, isPublished: true, name: 'Six ways in.', ...record })
  const depsFor = (row, editors = []) => ({
    latestPresentation: async () => null,
    publishedPresentation: async (shareId) => (shareId === 'abc' ? row : null),
    resolveSlateForUser: async (shareId, userId) => (shareId === 'abc' ? { slate, canRead: true, canEdit: editors.includes(userId) } : null),
  })
  // The owner's published deck.
  const fromOwner = await presentationsGet.handler(reader, { shareId: 'abc' }, { deps: depsFor(published('owner')), resource: slate })
  assert.equal(fromOwner.presentationId, 'pub-owner')
  assert.equal(fromOwner.published, true)
  assert.equal(fromOwner.steps.length, record.viewpoints.length)
  // A teammate who may edit the slate.
  const fromEditor = await presentationsGet.handler(reader, { shareId: 'abc' }, { deps: depsFor(published('mate'), ['mate']), resource: slate })
  assert.equal(fromEditor.presentationId, 'pub-mate')
  // Someone who may not edit it: never played as the slate's deck.
  await assert.rejects(presentationsGet.handler(reader, { shareId: 'abc' }, { deps: depsFor(published('stranger')), resource: slate }), /no presentation yet/)
  // The reader's own deck comes first.
  const own = { _id: 'mine', version: 3, userId: 'reader', name: 'Mine', ...record }
  const mine = await presentationsGet.handler(reader, { shareId: 'abc' }, { deps: { ...depsFor(published('owner')), latestPresentation: async (shareId, userId) => (userId === 'reader' ? own : null) }, resource: slate })
  assert.equal(mine.presentationId, 'mine')
})

// ─── review: spend, licensing, reuse, the publish trust boundary ────────────────────────────────

test('generation is never started without the time it usually takes, and at most two per deck', async () => {
  let generated = 0
  const generate = async () => { generated += 1; return ['https://cdn.example/g.png'] }
  const none = { items: [] }
  // 50 ms left: a generation would be paid for and then abandoned, so none is asked for.
  await resolveDirectionImages(aiDirection(), { search: async () => none, generate, timeLimitMs: 50 })
  assert.equal(generated, 0)
  const { direction, found } = await resolveDirectionImages(aiDirection(), { search: async () => none, generate, timeLimitMs: 7000, generateTypicalMs: 10 })
  assert.equal(generated, MAX_DECK_GENERATIONS)
  assert.equal(found, MAX_DECK_GENERATIONS)
  assert.ok(pendingImages(direction) >= 1)
})

test('a found picture is copied into Slatebox storage (licensed search), never hotlinked; a late one is kept', async () => {
  const copied = []
  const late = []
  const { direction } = await resolveDirectionImages(aiDirection(), {
    search: async (query) => ({ items: [{ link: `https://stranger.example/${encodeURIComponent(query)}.jpg`, displayLink: 'stranger.example', image: { contextLink: 'https://stranger.example/page' } }] }),
    copy: async (link) => { copied.push(link); return link.includes('lego') ? null : `https://store.slatebox.example/${copied.length}.jpg` },
    generate: null,
  })
  const urls = [direction.cover, ...direction.steps.flatMap((step) => [step.image, ...(step.images || [])])].filter((image) => image?.url).map((image) => image.url)
  assert.ok(urls.length >= 3)
  assert.ok(urls.every((url) => url.startsWith('https://store.slatebox.example/')), urls.join())
  assert.ok(direction.steps[1].image.credit.includes('stranger.example'))
  // A copy that fails (lego) is no picture: never the stranger's link.
  assert.equal(direction.steps[2].images[1].url, undefined)
  // A search that answers after the deadline: its picture goes to onLate, to be saved with the deck.
  let release
  const gate = new Promise((resolve) => { release = resolve })
  await resolveDirectionImages(aiDirection(), {
    search: async () => { await gate; return { items: [{ link: 'https://x.example/a.jpg' }] } },
    copy: async () => 'https://store.slatebox.example/late.jpg',
    timeLimitMs: 30,
    onLate: (hit) => late.push(hit),
  })
  release()
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.ok(late.length >= 1 && late[0].url === 'https://store.slatebox.example/late.jpg' && late[0].query)
})

test('pictures are reused across refines and restyles, matched by query, and the spend is estimated up front', async () => {
  const first = { ...aiDirection() }
  const { direction: withPictures } = await resolveDirectionImages(first, { search: async (query) => ({ items: [{ link: `https://x.example/${query.length}.jpg` }] }), copy: async (link) => link })
  // The next plan asks for the same pictures (and one new one): only the new one is searched.
  const next = normalizeDirection({ ...aiDirection(), steps: [...aiDirection().steps, { layout: 'split', nodeIds: ['b4', 'l7'], caption: 'Calls on the slate', image: { query: 'video call', why: 'calls on the slate' } }] }, whatIsSlatebox(), { name: NAME })
  const carried = carryImages(next, [withPictures])
  let searched = 0
  await resolveDirectionImages(carried, { search: async () => { searched += 1; return { items: [] } } })
  assert.equal(searched, pendingImages(carried))
  assert.equal(pendingImages(carried), 1)
  assert.equal(imageEstimateMicros(6), 6 * 5000 + MAX_DECK_GENERATIONS * 30000)
  assert.equal(imageEstimateMicros(0), 0)
  // The local direction (no AI) asks for pictures too, from its notes' words, not the slate's name.
  const { direction: local } = deckFor(whatIsSlatebox(), { name: NAME })
  assert.ok(pendingImages(local) >= 2)
  for (const step of local.steps) for (const image of [step.image, ...(step.images || [])].filter(Boolean)) assert.ok(!/slatebox/i.test(image.query), image.query)
})

test('publishing keeps only what the player needs: the slate copy is built on the server, directions are cleaned', () => {
  const slateDoc = {
    options: { name: 'What is Slatebox', secretSetting: 'x', viewPort: { width: 10000, height: 10000, zoom: 1 } },
    nodes: [
      { options: { id: 'n0', text: 'Slatebox', xPos: 1, yPos: 2, width: 100, height: 50, image: 'https://private.example/p.png', comments: ['c'], ai: { prompt: 'p' } }, relationships: { associations: [{ parentId: 'n0', childId: 'b1', lineColor: '#000', secret: 1 }] } },
      { options: { id: 'b1', text: 'Free', xPos: 200, yPos: 2, width: 100, height: 50 } },
    ],
  }
  const copy = JSON.parse(playerSlateCopy(slateDoc))
  assert.deepEqual(Object.keys(copy.options).sort(), ['name', 'viewPort'])
  assert.equal(copy.options.viewPort.zoom, undefined)
  assert.equal(copy.nodes[0].options.image, undefined)
  assert.equal(copy.nodes[0].options.comments, undefined)
  assert.equal(copy.nodes[0].relationships.associations[0].secret, undefined)
  assert.equal(copy.nodes[1].relationships.associations.length, 0)
  assert.equal(playerSlateCopy({}), null)
  // A note a board still hides is not in the copy anyone with the link gets, nor is the line to it; once answered, both are.
  const board = (laneId) => ({ version: 1, kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['b1'] }] } } })
  for (const [laneId, there] of [['tray', false], ['yes', true]]) {
    const asked = structuredClone(slateDoc)
    asked.nodes[0].relationships.associations = [{ parentId: 'n0', childId: 'b1' }]
    const got = JSON.parse(playerSlateCopy({ ...asked, creative: { revision: 1, model: board(laneId) } }))
    assert.deepEqual([got.nodes.map((n) => n.options.id), got.nodes[0].relationships.associations.length], there ? [['n0', 'b1'], 1] : [['n0'], 0])
  }
  const cleaned = sanitizeDirectionShape({ style: 'nope', steps: [{ layout: 'dive', nodeIds: ['a', { $gt: '' }, 'x'.repeat(200)], image: { query: 'q', why: 'w', url: 'javascript:alert(1)' }, roll: 400 }], extra: 'dropped' })
  assert.equal(cleaned.style.id, 'voyage')
  assert.deepEqual(cleaned.steps[0].nodeIds, ['a'])
  assert.equal(cleaned.steps[0].image.url, undefined)
  assert.equal(cleaned.steps[0].roll, 15)
  assert.equal(cleaned.extra, undefined)
  assert.equal(sanitizeDirectionShape({ steps: null }), null)
})

test('a published copy has the words on its lines, how they are set and where the ends are pinned, with 3D on and off, and nothing else new of a line', () => {
  const line = { id: 'l', parentId: 'a', childId: 'b', lineColor: '#111', label: 'cold', labelPosition: 0.2, labelFontSize: 24, sourceAnchor: { x: 1, y: 0.5, by: 'Ana' }, targetAnchor: null, comments: ['c'] }
  const slate = (lines) => ({ options: { name: 'Plan' }, nodes: [{ options: { id: 'a', text: 'A' }, relationships: { associations: lines } }, { options: { id: 'b', text: 'B' } }] })
  const linesOf = (lines, solids) => JSON.parse(playerSlateCopy(slate(lines), { solids })).nodes[0].relationships.associations
  for (const solids of [true, false]) {
    assert.deepEqual(linesOf([line], solids), [{ parentId: 'a', childId: 'b', lineColor: '#111', sourceAnchor: { x: 1, y: 0.5 }, label: 'cold', labelPosition: 0.2, labelFontSize: 24 }])
    // a line without words is published as before, whatever its record says beside them
    assert.deepEqual(linesOf([{ parentId: 'a', childId: 'b' }, { parentId: 'a', childId: 'b', label: '', labelFontSize: 24 }, { parentId: 'a', childId: 'b', label: { $gt: '' }, sourceAnchor: { x: 'left', y: 0 } }], solids), Array(3).fill({ parentId: 'a', childId: 'b' }))
    assert.deepEqual(linesOf([{ ...line, labelPosition: '0.2', labelFontSize: null }], solids)[0].labelPosition, undefined)
  }
  // the words of a line that ends on a note a board still hides stay with it
  const workshop = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['b'] }] } })
  for (const [laneId, there] of [['tray', false], ['yes', true]]) for (const [from, to] of [['a', 'b'], ['b', 'a']]) {
    const asked = { ...slate([{ parentId: from, childId: to, label: 'the quokka did it' }]), creative: { revision: 1, model: { version: 1, kind: 'workshop', workshop: workshop(laneId) } } }
    assert.equal(playerSlateCopy(asked, { solids: true }).includes('quokka'), there, `${laneId}, ${from} to ${to}`)
  }
})

test('a published copy has a note\'s words as far as a slate\'s own plan lets them go; the whole copy stays bounded, and what is shortened is counted and said', () => {
  const of = (texts, labels = []) => ({ options: {}, nodes: texts.map((text, i) => ({ options: { id: `n${i}`, text }, relationships: { associations: i ? [] : labels.map((label) => ({ parentId: 'n0', childId: 'n1', label })) } })) })
  const read = (slate) => { const { slateJSON, shortened } = playerSlate(slate, { solids: true }); return { size: slateJSON.length, nodes: JSON.parse(slateJSON).nodes, shortened } }
  // a slate's own limits (slateboxjs operations): a note's text, the words on a connector
  assert.deepEqual([NODE_KEYS.text.spec().maxLength, CONNECTOR_KEYS.label.spec.maxLength], [PLAYER_WORDS.note, PLAYER_WORDS.line])
  const whole = `${'word '.repeat(1999)}end.`, one = read(of([whole], ['l'.repeat(500)]))
  assert.equal(one.nodes[0].options.text, whole)
  assert.equal(one.nodes[0].relationships.associations[0].label.length, 500)
  assert.deepEqual(one.shortened, { notes: 0, lines: 0 })
  assert.equal(shortenedWords(one.shortened), '')
  // one more than that: the beginning, never half a character
  const over = read(of([`${'a'.repeat(9999)}\u{1F600}`, 'b'], ['l'.repeat(501)]))
  assert.equal(over.nodes[0].options.text, 'a'.repeat(9999))
  assert.deepEqual(over.shortened, { notes: 1, lines: 1 })
  assert.equal(shortenedWords(over.shortened), 'Visitors see only the beginning of the words on 1 note and 1 line: they are too long for a published presentation.')
  // 2,000 notes of 10,000: every one has what it always had, all of them together no more than the shared amount above it
  const many = read(of(Array(2000).fill('m'.repeat(10_000)), Array(200).fill('q'.repeat(400))))
  const lengths = many.nodes.map(({ options }) => options.text.length)
  assert.equal(Math.min(...lengths), PLAYER_WORDS.always)
  assert.equal(lengths.reduce((sum, n) => sum + n, 0), 2000 * PLAYER_WORDS.always + PLAYER_WORDS.notes)
  assert.deepEqual(many.shortened, { notes: 2000 - lengths.filter((n) => n === 10_000).length, lines: 0 })
  assert.match(shortenedWords(many.shortened), /^Visitors see only the beginning of the words on 1875 notes:/)
  // lines have an amount of their own: long notes take none of it, and it ends too
  const lines = Array.from({ length: 10 }, (_, i) => ({ options: { id: `n${i}`, text: 'x' }, relationships: { associations: Array(200).fill({ parentId: `n${i}`, childId: 'n0', label: 'w'.repeat(500) }) } }))
  const told = read({ options: {}, nodes: lines }), words = told.nodes.flatMap(({ relationships }) => relationships.associations).reduce((sum, { label = '' }) => sum + label.length, 0)
  assert.equal(words, PLAYER_WORDS.lines)
  assert.deepEqual(told.shortened, { notes: 0, lines: 1600 })
})

test('a person swaps a picture before publishing: drawn art for good, or another picture (never the same one)', async () => {
  const { pictureChange } = await import('../web/app/server/methods/presentationDeck.mjs')
  const { pictureSlots } = await import('../web/app/imports/ui/components/presentations/presentationCompose.mjs')
  const { direction } = await resolveDirectionImages(aiDirection(), { search: async (query) => ({ items: [{ link: `https://x.example/${query.length}.jpg` }] }), copy: async (link) => link })
  const row = { presentationData: JSON.stringify(whatIsSlatebox()), direction, style: direction.style }
  const slot = pictureSlots(JSON.parse(JSON.stringify(direction))).findIndex(({ image }) => image.url)
  const art = await pictureChange(row, { slot, action: 'art' })
  const artImage = pictureSlots(art.direction)[slot].image
  assert.equal(artImage.url, undefined)
  assert.equal(pendingImages(art.direction), pendingImages(direction))
  const shown = pictureSlots(JSON.parse(JSON.stringify(direction)))[slot].image.url
  const next = await pictureChange(row, { slot, action: 'next' }, { search: async () => ({ items: [{ link: shown }, { link: 'https://y.example/other.jpg', displayLink: 'y.example' }] }), copy: async (link) => link })
  assert.equal(pictureSlots(next.direction)[slot].image.url, 'https://y.example/other.jpg')
  assert.equal(await pictureChange(row, { slot: 99, action: 'art' }), null)
  assert.equal(await pictureChange(row, { slot, action: 'next' }, { search: async () => ({ items: [{ link: shown }] }) }), null)
})

test('a searched picture names its source where it shows (its licence asks for attribution); a generated one needs none', async () => {
  const { direction } = await resolveDirectionImages(aiDirection(), {
    search: async (query) => (query.includes('bridge') ? { items: [{ link: 'https://stranger.example/bridge.jpg', displayLink: 'stranger.example', image: { contextLink: 'https://stranger.example/page' } }] } : { items: [] }),
    copy: async () => 'https://store.slatebox.example/bridge.jpg',
    generate: async () => ['https://store.slatebox.example/made.png'],
  })
  const deck = composeDeck(whatIsSlatebox(), direction)
  const shown = deck.stageNotes.filter((note) => note.image === 'https://store.slatebox.example/bridge.jpg')
  assert.ok(shown.length >= 1)
  assert.ok(shown.every((note) => note.credit === 'stranger.example'))
  assert.ok(deck.stageNotes.filter((note) => note.image === 'https://store.slatebox.example/made.png').every((note) => !note.credit))
  // The credit is the player's to show (the deck names it on the steps where the picture shows), never an option
  // on the note the slate wears.
  const { wearStyle } = await import('../web/app/imports/ui/components/presentations/presentationBake.mjs')
  const worn = wearStyle(slateOfLayout(whatIsSlatebox(), NAME), direction.style, { direction, name: NAME })
  assert.ok(worn.slate.nodes.every((node) => node.options.credit === undefined))
})

test('a restyle (or another picture) of a published version gives it a new share card; an unpublished one keeps none', async () => {
  const { shareCardChange } = await import('../web/app/server/methods/presentationDeck.mjs')
  const row = { ...deckRecord({ layout: whatIsSlatebox(), direction: aiDirection(), style: 'neon', name: NAME }), isPublished: true, imageUrl: 'https://store.example/present_P_g1.png', snapshotGeneration: 'g1' }
  const change = styleChange(row, { id: 'sketch' })
  const card = shareCardChange(row, change, 'g2')
  assert.equal(card.generation, 'g2')
  assert.equal(card.look.style.id ?? card.look.style, 'sketch')
  assert.deepEqual(card.look.direction, change.direction)
  assert.deepEqual(card.replaces, { url: 'https://store.example/present_P_g1.png', generation: 'g1' })
  // Not published: nothing to render. A change that leaves the look alone (no new direction): none.
  assert.equal(shareCardChange({ ...row, isPublished: false }, change, 'g2'), null)
  assert.equal(shareCardChange(row, { isPublic: true }, 'g2'), null)
  // Published with no card yet: a card, replacing nothing.
  assert.equal(shareCardChange({ ...row, imageUrl: undefined }, change, 'g2').replaces, null)
})

test('a deck keeps its pictures by web address: an SVG written into the address is neither kept nor drawn', () => {
  const layout = { nodes: [{ nodeId: 'a', text: 'A', childrenNodes: [] }, { nodeId: 'b', text: 'B', childrenNodes: [] }] }
  const held = 'data:image/svg+xml,%3Csvg%3E%3C/svg%3E', web = 'https://pictures.test/a.png'
  for (const [url, times] of [[held, 0], [web, 4]]) {
    const image = { query: 'q', why: 'w', url }
    const raw = { title: 'T', cover: image, steps: [{ nodeIds: ['a'], image, images: [image] }, { nodeIds: ['b'], image }] }
    assert.equal(JSON.stringify(normalizeDirection(raw, layout, { name: 'N' })).split(url).length - 1, times, `published: ${url}`)
    assert.equal(JSON.stringify(sanitizeDirectionShape(raw)).split(url).length - 1, times, `from a browser: ${url}`)
    assert.equal(JSON.stringify(composeDeck(layout, raw, { style: 'editorial' })).includes(url), Boolean(times), `drawn: ${url}`)
  }
})
