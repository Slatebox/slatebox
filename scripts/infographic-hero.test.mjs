// The optional image hero (P2-6; docs/infographics-contract.md §5.3): a picture with no text in it, made by the model
// bound to images.accent (following Generating images while unbound), once and then at most heroRegenerations more per
// infographic (3, the owner's), each one of the free agent requests (meter feature infographic-hero), labeled as
// agent-drawn with an optional credit line naming the model; the record keeps the model and the date.
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { boxOfNote, recordFromView, recordView } from '../web/app/imports/api/common/infographics/model.mjs'
import assert from 'node:assert/strict'
import { HERO_LABEL, HERO_WORDS, heroAllowed, heroBox, heroConcept, heroNotesOn, heroOperations, heroPrompt, heroShape, modelWords, paletteWords } from '../web/app/server/infographics/hero.mjs'
import { makeHero } from '../web/app/server/infographics/pipeline.mjs'
import { plansOf } from '../web/app/imports/api/common/infographics/compile.mjs'
import { FIXTURES } from './infographic-compile-fixtures.mjs'
import { nativeSlate } from './infographic-native-fixtures.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { capsPlaceholders } from '../web/app/server/ai-control/lint.mjs'
import { followChain, surface, surfaceForRequest } from '../web/app/server/ai-control/catalogue.mjs'
import { AGENT_FEATURES } from '../web/app/server/metering/agent-allowance.mjs'
import { METER_FEATURES, REQUEST_FEATURES, SURFACES } from '../web/app/imports/api/common/infographics/contract.mjs'

const THEME = { colors: { paper: '#F7F3EA', ink: '#1B1B1B', anchor: '#1B2A4A', accents: ['#E4572E', '#2E86AB'] } }
const content = {
  v: 1, title: 'Remote work in 2026', keyMessage: 'Most US workers now mix office and home.', facts: [],
  sections: [{ id: 'top', kind: 'hero', data: { concept: 'a calm home office beside a city office' } }, { id: 'foot', kind: 'footer', data: {} }],
}
const record = (hero) => ({
  v: 1, content, styleId: 'editorial', layout: 'stack', seed: 1,
  frame: { preset: 'portrait', box: { x: 100, y: 200, w: 1080, h: 1350 } },
  sections: { top: { groupId: 'g-top', box: { x: 160, y: 260, w: 960, h: 520 } }, foot: { groupId: 'g-foot', box: { x: 160, y: 1400, w: 960, h: 80 } } },
  ...(hero && { hero }),
})

test('the surface: its own part, following Generating images until bound, on the free agent allowance', () => {
  assert.equal(SURFACES.hero, 'images.accent')
  assert.deepEqual(followChain('images.accent'), ['images.accent', 'images', 'default'])
  assert.deepEqual([...surface('images.accent').needs], ['images'])
  assert.equal(surfaceForRequest(REQUEST_FEATURES.hero), 'images.accent')
  assert.deepEqual([...surface('images.accent').meterFeatures], [METER_FEATURES.hero])
  assert.ok(AGENT_FEATURES.includes(METER_FEATURES.hero))
  assert.ok(AGENT_FEATURES.includes(METER_FEATURES.plan))
})

test('the cap: a first picture, then heroRegenerations more; off when the operator turns it off', () => {
  const config = infographicsConfig({})
  assert.deepEqual(heroAllowed(record(), config), { ok: true, regenerations: 0 })
  const made = (n) => record({ noteId: 'h1', mode: 'raster', accent: 'raster', model: 'gpt-image-2.6', madeAt: '2026-12-02T00:00:00.000Z', regenerations: n })
  assert.deepEqual(heroAllowed(made(0), config), { ok: true, regenerations: 1 })
  assert.deepEqual(heroAllowed(made(2), config), { ok: true, regenerations: 3 })
  assert.deepEqual(heroAllowed(made(3), config), { refused: 'cap', message: HERO_WORDS.cap(3) })
  // a vector hero is not a picture made: the first picture is still the first
  assert.deepEqual(heroAllowed(record({ mode: 'vector' }), config), { ok: true, regenerations: 0 })
  assert.equal(heroAllowed(made(0), infographicsConfig({ infographics: { heroRegenerations: 0 } })).refused, 'cap')
  assert.equal(heroAllowed(record(), infographicsConfig({ infographics: { hero: false } })).refused, 'off')
  // the words: plain, and never about payment
  for (const words of [HERO_WORDS.cap(3), HERO_WORDS.off]) assert.doesNotMatch(words, /pay|credit|top.?up|\$|price/i)
})

test('the model is told which part of the picture its place shows, so nothing it draws is cut', () => {
  assert.match(heroShape({ w: 1080, h: 270 }), /middle quarter of the picture's height is shown, as a wide strip: draw everything in one single row/)
  assert.match(heroShape({ w: 1080, h: 384 }), /middle third of the picture's height/)
  assert.match(heroShape({ w: 1080, h: 400 }), /middle half of the picture's height/)
  assert.match(heroShape({ w: 1690, h: 300 }), /middle quarter/)
  assert.match(heroShape({ w: 300, h: 1000 }), /middle third of the picture's width is shown/)
  // never more than is really seen
  const PART = { 'three quarters': 0.75, 'two thirds': 2 / 3, half: 0.5, third: 1 / 3, quarter: 0.25 }
  for (let w = 200; w <= 2000; w += 37) for (const h of [270, 384, 540, 786, 1000]) {
    const shape = w / h, drawn = shape >= 1.25 ? 1.5 : shape <= 0.8 ? 2 / 3 : 1, seen = Math.min(shape / drawn, drawn / shape), part = heroShape({ w, h }).match(/middle (.+?) of/)?.[1]
    if (!part) assert.ok(seen > 0.92, `${w} x ${h}`)
    else assert.ok(PART[part] <= seen + 0.001 || seen < 0.25, `${w} x ${h}: ${part} of ${seen.toFixed(2)}`)
  }
  // one that shows all of it, or no place, has nothing to say
  for (const box of [{ w: 950, h: 640 }, { w: 700, h: 700 }, undefined, { w: 0, h: 10 }, { w: 10, h: 0 }]) assert.equal(heroShape(box), '')
  assert.ok(heroPrompt(content, THEME, { w: 1080, h: 270 }).startsWith(heroPrompt(content, THEME)))
  assert.deepEqual(capsPlaceholders(heroPrompt(content, THEME, { w: 1080, h: 270 })), [])
})

test('the picture\'s prompt: the concept and the theme\'s palette, and no text at all in the picture', () => {
  const prompt = heroPrompt(content, THEME)
  assert.match(prompt, /a calm home office beside a city office/)
  assert.match(prompt, /anchor #1b2a4a/)
  assert.match(prompt, /no text at all/)
  assert.doesNotMatch(prompt, /Remote work in 2026/, 'the title is never asked for in the picture')
  assert.deepEqual(capsPlaceholders(prompt), [])
  assert.equal(heroConcept({ title: 'Only a title', sections: [] }), 'Only a title')
  assert.match(paletteWords(null), /neutral/)
  assert.equal(modelWords('gpt-image-2.6 <script>'), 'gpt-image-2.6 script')
})

test('the notes: the picture where the hero section is, its label, the credit line, and the old hero taken off', () => {
  assert.deepEqual(heroBox(record()), { x: 160, y: 260, w: 960, h: 520, sectionId: 'top' })
  const slate = { nodes: [
    { options: { id: 'art1', sbRole: 'art', sbPart: { section: 'top', slot: 'scene' } } },
    { options: { id: 'old', sbRole: 'hero', sbPart: { section: 'top', slot: 'image' } } },
    { options: { id: 'lab', sbRole: 'badge', sbPart: { section: 'top', slot: 'accent-label' } } },
    { options: { id: 'keep', sbRole: 'title', sbPart: { section: 'top', slot: 'title' } } },
    { options: { id: 'free' } },
  ] }
  assert.deepEqual(heroNotesOn(slate, record({ noteId: 'old', mode: 'raster' })).sort(), ['art1', 'lab', 'old'])
  const { operations, hero } = heroOperations({ record: record(), photo: { url: '/files/u_x.png', width: 1024, height: 1024 }, model: 'gpt-image-2.6', now: Date.UTC(2026, 11, 2), ids: { image: 'i', label: 'l', credit: 'c' }, old: ['art1'] })
  assert.deepEqual(operations[0], { kind: 'delete_nodes', target: { ids: ['art1'] } })
  const [image, label, credit] = operations.slice(1)
  assert.deepEqual([image.ids, image.x, image.y, image.width, image.height, image.style.role, image.style.part], [['i'], 160, 260, 960, 520, 'hero', { section: 'top', slot: 'image' }])
  assert.equal(image.photo.url, '/files/u_x.png')
  assert.equal(label.text, HERO_LABEL)
  assert.equal(label.text, 'Agent-drawn image')
  assert.equal(credit.text, 'Image made by gpt-image-2.6')
  assert.deepEqual(hero, { noteId: 'i', mode: 'raster', accent: 'raster', model: 'gpt-image-2.6', madeAt: '2026-12-02T00:00:00.000Z', regenerations: 0, box: { x: 160, y: 260, w: 960, h: 520 } })
  const without = heroOperations({ record: record(), photo: { url: '/files/u_x.png', width: 1, height: 1 }, model: 'm', now: 0, ids: { image: 'i', label: 'l', credit: 'c' }, credit: false })
  assert.equal(without.operations.some((op) => op.ids?.[0] === 'c'), false)
})

// A picture asked for by an agent for a page that has none lay over its heading (2026-12-29).
test('a page without a picture gets one that covers nothing: beside no word, twice in the same place, and in the place of one taken out', async () => {
  const no = { id: 'none', kind: 'hero', data: { mode: 'none' } }
  let n = 0
  const deps = { newId: () => `new-${++n}`, makePicture: async () => ({ url: '/files/u_pic.png', key: 'u_pic.png', width: 1024, height: 512, model: 'm' }) }
  const boxes = (slate) => slate.nodes.map(({ options: o }, order) => ({ id: o.id, text: o.text, section: o.sbPart?.section, slot: o.sbPart?.slot, order, ...boxOfNote(o) }))
  const meet = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  const ask = async (slate) => {
    const out = await makeHero({ principal: { userId: 'ana' }, deps, config: infographicsConfig({}) }, { slate, record: recordView(slate) })
    assert.ok(out.operations, out.message)
    return { out, slate: plansOf(out.operations, 'A picture').reduce((now, plan) => applyPlanToJSON(now, plan, { requireMatches: true }).slate, slate) }
  }
  for (const [name, content] of Object.entries(FIXTURES)) {
    for (const [how, given, styleOf] of [['drawn by the compiler', content, {}], ['none', { ...content, sections: [...content.sections.filter((s) => s.kind !== 'hero'), no] }, {}], ['none, wide', { ...content, sections: [...content.sections.filter((s) => s.kind !== 'hero'), no] }, { frame: 'landscape' }]]) {
      const label = `${name}, ${how}`
      const { slate: before } = nativeSlate(given, styleOf), page = (slate) => boxes(slate).find(({ slot }) => slot === 'backdrop')
      const first = await ask(before)
      const picture = boxes(first.slate).find(({ id }) => id === first.out.record.hero.noteId)
      const over = boxes(first.slate).filter((one) => one.section && one.section !== picture.section && one.section !== 'page' && meet(one, picture))
      // (a page's callouts point into its picture: they are before it, in the order they were)
      const callouts = new Set(given.sections.filter((s) => s.kind === 'callout').map((s) => s.id))
      assert.deepEqual(over.filter(({ section }) => !callouts.has(section)).map(({ id }) => id), [], `${label}: it covers nothing`)
      assert.ok(over.every(({ order }) => order > picture.order), `${label}: no callout is under it`)
      const inOrder = (slate) => boxes(slate).filter(({ id }) => over.some((one) => one.id === id)).sort((a, b) => a.order - b.order).map(({ id }) => id)
      assert.deepEqual(inOrder(first.slate), inOrder(before), label)
      assert.ok(picture.width >= 300 && picture.height >= 80, `${label}: ${picture.width} by ${picture.height}`)
      const now = page(first.slate)
      assert.ok(picture.y >= now.y && picture.y + picture.height <= now.y + now.height && picture.x >= now.x, `${label}: on the page`)
      assert.deepEqual(first.out.record.frame.box, { x: now.x, y: now.y, w: now.width, h: now.height }, `${label}: the page as it is now is remembered`)
      // nothing else moved, unless the page was laid out again with a place for it: then it says what it said
      const again = first.out.operations.some((op) => op.kind === 'delete_nodes' && op.target.ids.includes(page(before).id))
      const rest = (slate) => boxes(slate).filter(({ section, slot }) => section !== picture.section && slot !== 'backdrop').map(({ id, x, y, text }) => (again ? `${text}` : `${id} ${x} ${y}`)).sort()
      assert.deepEqual(rest(first.slate), rest(before), label)
      if (again) assert.equal(now.height, page(before).height, `${label}: the page keeps its size`)
      const second = await ask(first.slate)
      const next = boxes(second.slate).find(({ id }) => id === second.out.record.hero.noteId)
      assert.deepEqual([next.x, next.y, next.width, next.height, page(second.slate).height], [picture.x, picture.y, picture.width, picture.height, now.height], `${label}: another one, in its place`)
      assert.equal(second.slate.nodes.length, first.slate.nodes.length)
      // taken out by hand, and asked for once more: its strip is empty, the page grows no further
      const without = (slate) => applyPlanToJSON(slate, { message: 'Out', operations: [{ kind: 'delete_nodes', target: { ids: boxes(slate).filter(({ section }) => section === picture.section).map(({ id }) => id) } }] }, { requireMatches: true }).slate
      const third = await ask(without(second.slate)), fourth = await ask(without(third.slate))
      // (a compiler's own strip can be too low for a picture, or hold callouts: then the page grows, once)
      if (how !== 'drawn by the compiler') assert.equal(page(third.slate).height, now.height, `${label}: no second strip`)
      assert.equal(page(fourth.slate).height, page(third.slate).height, `${label}: never strip upon strip`)
    }
  }
})

test('the strip a page grows by: above the heading, or below when something else is there', () => {
  const rec = { content: { sections: [] }, frame: { box: { x: 0, y: 0, w: 1000, h: 1000 }, noteId: 'p' }, sections: {} }
  const note = (id, x, y, width, height) => ({ options: { id, xPos: x, yPos: y, width, height } })
  const nodes = [note('p', 0, 0, 1000, 1000), note('words', 60, 40, 880, 900)]
  const above = heroBox(rec, { nodes })
  assert.deepEqual([above.y, above.h, above.page.y, above.page.h], [-300, 300, -360, 1360])
  const other = note('other', 0, -200, 400, 100), below = heroBox(rec, { nodes: [...nodes, other] })
  assert.deepEqual([below.y, below.h, below.page.y, below.page.h], [1000, 300, 0, 1360])
  // something on both sides: nowhere, but for a picture that was made already
  const both = { nodes: [...nodes, other, note('under', 0, 1200, 400, 100)] }
  assert.equal(heroBox(rec, both), null)
  assert.equal(heroBox(rec, both, { grow: 'always' }).y, -300)
  // and never when the page can be laid out again
  assert.equal(heroBox(rec, { nodes }, { grow: false }), null)
})

test('makeHero: one picture, placed with the record\'s hero; refusals keep their words', async () => {
  let n = 0
  const asked = []
  const deps = {
    themeById: () => THEME,
    newId: () => `id${++n}`,
    makePicture: async (_principal, request) => { asked.push(request); return { url: '/files/u_pic.png', key: 'u_pic.png', width: 1024, height: 1024, model: 'gpt-image-2.6' } },
  }
  const now = () => Date.UTC(2026, 11, 2)
  const before = record({ noteId: 'old', mode: 'raster', accent: 'raster', model: 'stability', madeAt: 'x', regenerations: 1 })
  const slate = { nodes: [{ options: { id: 'old', sbRole: 'hero', sbPart: { section: 'top', slot: 'image' } } }] }
  const out = await makeHero({ principal: { userId: 'ana' }, deps, config: infographicsConfig({}), now }, { slate, record: before })
  assert.equal(asked.length, 1)
  assert.deepEqual([asked[0].width, asked[0].height], [960, 520])
  assert.match(asked[0].prompt, /no text at all/)
  assert.deepEqual(out.operations[0], { kind: 'delete_nodes', target: { ids: ['old'] } })
  assert.deepEqual(out.record.hero, { noteId: 'id1', mode: 'raster', accent: 'raster', model: 'gpt-image-2.6', madeAt: '2026-12-02T00:00:00.000Z', regenerations: 2, box: { x: 160, y: 260, w: 960, h: 520 } })
  // stored as v2 provenance (inert), the hero kept in it
  assert.deepEqual(out.operations.at(-1), { kind: 'update_slate', changes: { infographic: recordFromView(out.record) } })
  assert.equal(out.operations.at(-1).changes.infographic.v, 2)
  assert.deepEqual(out.operations.at(-1).changes.infographic.provenance.hero, out.record.hero)
  assert.equal(out.stored, 'u_pic.png')
  // the cap, the allowance spent, no image model: plain sentences, nothing made
  const capped = await makeHero({ principal: { userId: 'ana' }, deps, config: infographicsConfig({}), now }, { slate, record: record({ ...before.hero, regenerations: 3 }) })
  assert.deepEqual([capped.refused, capped.status], ['cap', 409])
  const spent = await makeHero({ principal: { userId: 'ana' }, deps: { ...deps, makePicture: async () => ({ refused: 'allowance', message: 'You have no free agent requests left today. They come back tomorrow.' }) }, config: infographicsConfig({}), now }, { slate, record: record() })
  assert.deepEqual([spent.refused, spent.status], ['allowance', 402])
  assert.equal(asked.length, 1, 'a refusal before the model made nothing')
  const none = await makeHero({ principal: { userId: 'ana' }, deps, config: infographicsConfig({}), now }, { slate, record: null })
  assert.equal(none.status, 404)
})
