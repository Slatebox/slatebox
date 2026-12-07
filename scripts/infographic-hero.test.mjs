// The optional image hero (P2-6; docs/infographics-contract.md §5.3): a picture with no text in it, made by the model
// bound to images.accent (following Generating images while unbound), once and then at most heroRegenerations more per
// infographic (3, the owner's), each one of the free agent requests (meter feature infographic-hero), labeled as
// agent-drawn with an optional credit line naming the model; the record keeps the model and the date.
import test from 'node:test'
import { recordFromView } from '../web/app/imports/api/common/infographics/model.mjs'
import assert from 'node:assert/strict'
import { HERO_LABEL, HERO_WORDS, heroAllowed, heroBox, heroConcept, heroNotesOn, heroOperations, heroPrompt, modelWords, paletteWords } from '../web/app/server/infographics/hero.mjs'
import { makeHero } from '../web/app/server/infographics/pipeline.mjs'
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
  assert.deepEqual(hero, { noteId: 'i', mode: 'raster', accent: 'raster', model: 'gpt-image-2.6', madeAt: '2026-12-02T00:00:00.000Z', regenerations: 0 })
  const without = heroOperations({ record: record(), photo: { url: '/files/u_x.png', width: 1, height: 1 }, model: 'm', now: 0, ids: { image: 'i', label: 'l', credit: 'c' }, credit: false })
  assert.equal(without.operations.some((op) => op.ids?.[0] === 'c'), false)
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
  assert.deepEqual(out.record.hero, { noteId: 'id1', mode: 'raster', accent: 'raster', model: 'gpt-image-2.6', madeAt: '2026-12-02T00:00:00.000Z', regenerations: 2 })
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
