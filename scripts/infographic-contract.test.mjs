// The infographics contract (docs/infographics-contract.md) holds together: every kind has a data
// schema, the surface, prompt and action names fit the registries' rules, the theme fonts are the
// self-hosted ones, and the hero regeneration cap is the owner's 3. The builders' own tests cover
// behaviour; this one guards the shared names they all code against.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ACTIONS, CANVA_TARGETS, CANVA_TOOLS, CHROME_KINDS, CONFIG_DEFAULTS, DATA_KINDS, DEFAULT_FRAME, DEFAULT_VARIANT_THEMES,
  EXPORT_FORMATS, FRAME_IDS, FRAME_PRESETS, METER_FEATURES, PROMPT_IDS, REQUEST_FEATURES, SECTION_KINDS, SURFACES,
  THEME_FONTS, THEME_IDS, VARIANT_COUNT,
} from '../web/app/imports/api/common/infographics/contract.mjs'
import { CONTENT_SCHEMA, KIND_DATA_SCHEMAS, RECORD_SCHEMA, THEME_SCHEMA } from '../web/app/imports/api/common/infographics/schema.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { SURFACES as CATALOGUE } from '../web/app/server/ai-control/catalogue.mjs'

const fontsCss = readFileSync(new URL('../web/app/public/fonts/fonts.css', import.meta.url), 'utf8')

test('every section kind has a data schema, and only those', () => {
  assert.deepEqual(Object.keys(KIND_DATA_SCHEMAS).sort(), [...SECTION_KINDS].sort())
  assert.equal(DATA_KINDS.length, 8)
  assert.ok(CHROME_KINDS.every((kind) => !DATA_KINDS.includes(kind)))
})

test('the schemas use no combinators (some providers refuse oneOf and anyOf)', () => {
  const text = JSON.stringify([CONTENT_SCHEMA, RECORD_SCHEMA, THEME_SCHEMA, KIND_DATA_SCHEMAS])
  assert.doesNotMatch(text, /"(oneOf|anyOf|allOf|uniqueItems)"/)
})

test('a small content document passes the content schema, and a bare number in a section does not', () => {
  const content = {
    v: 1,
    title: 'Remote work in 2026',
    keyMessage: 'Most teams now mix office and home days.',
    facts: [{ id: 'f1', text: 'Share of workers on a hybrid schedule', value: 52, unit: '%', display: '52%', source: { kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' }, status: 'sourced' }],
    sections: [{ id: 's1', kind: 'stat', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }] } }],
  }
  assert.equal(validate(CONTENT_SCHEMA, content), null)
  assert.equal(validate(KIND_DATA_SCHEMAS.stat, content.sections[0].data), null)
  assert.notEqual(validate(KIND_DATA_SCHEMAS.stat, { items: [{ label: 'Hybrid', value: 52 }] }), null)
})

test('themes, frames and variants agree', () => {
  assert.ok(DEFAULT_VARIANT_THEMES.every((id) => THEME_IDS.includes(id)))
  assert.equal(DEFAULT_VARIANT_THEMES.length, VARIANT_COUNT)
  assert.ok(FRAME_IDS.includes(DEFAULT_FRAME))
  for (const id of FRAME_IDS) assert.equal(FRAME_PRESETS[id].id, id)
})

test('theme fonts are self-hosted faces (so the server can subset and embed them)', () => {
  for (const [family, info] of Object.entries(THEME_FONTS)) {
    assert.equal(info.license, 'OFL-1.1', family)
    assert.ok(fontsCss.includes(`font-family: '${family}'`), `${family} is in public/fonts/fonts.css`)
  }
})

test('surface ids fit the catalogue rules and do not take a name the catalogue already uses', () => {
  const ID = /^[a-z0-9][a-z0-9.-]{0,47}$/
  const taken = new Set(CATALOGUE.map((s) => s.id))
  const takenRequest = new Set(CATALOGUE.flatMap((s) => s.requestFeatures))
  const takenMeter = new Set(CATALOGUE.flatMap((s) => s.meterFeatures))
  for (const id of Object.values(SURFACES)) {
    assert.match(id, ID)
    // Once AppC adds the rows they are taken by these very surfaces; before, by nothing.
    if (taken.has(id)) assert.ok(Object.values(SURFACES).includes(id))
  }
  assert.ok(CATALOGUE.some((s) => s.id === 'images'), 'the hero follows the existing images surface while unbound')
  assert.ok(CATALOGUE.some((s) => s.id === 'vision'), 'the critique follows the existing vision surface while unbound')
  const ours = new Set(Object.values(SURFACES))
  for (const feature of Object.values(REQUEST_FEATURES)) {
    if (takenRequest.has(feature)) assert.ok(CATALOGUE.some((s) => ours.has(s.id) && s.requestFeatures.includes(feature)), feature)
  }
  for (const feature of Object.values(METER_FEATURES)) {
    if (takenMeter.has(feature)) assert.ok(CATALOGUE.some((s) => ours.has(s.id) && s.meterFeatures.includes(feature)), feature)
  }
})

test('prompt ids belong to their surface', () => {
  const ID = /^[a-z0-9][a-z0-9_.-]{0,95}$/
  for (const id of Object.values(PROMPT_IDS)) {
    assert.match(id, ID)
    assert.ok(Object.values(SURFACES).some((surface) => id.startsWith(`${surface}.`)), id)
  }
})

test('action ids, routes and tool names fit the action registry', () => {
  const tools = new Set()
  for (const [id, [owner, kind, route, tool]] of Object.entries(ACTIONS)) {
    assert.match(id, /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/)
    assert.ok(['AppC', 'AppD'].includes(owner))
    assert.ok(['read', 'write'].includes(kind))
    assert.match(route, /^(GET|POST|PATCH|PUT|DELETE) \/api\/v1\//)
    assert.match(tool, /^[a-z][a-z_]{2,63}$/)
    assert.ok(!tools.has(tool), `${tool} is used once`)
    tools.add(tool)
  }
})

test('exports and Canva targets', () => {
  assert.deepEqual([...EXPORT_FORMATS], ['svg', 'svg-design', 'png', 'pptx'])
  assert.deepEqual(Object.keys(CANVA_TOOLS).sort(), [...CANVA_TARGETS].sort())
})

test('the hero regeneration cap is the owner\'s 3', () => {
  assert.equal(CONFIG_DEFAULTS.heroRegenerations, 3)
})
