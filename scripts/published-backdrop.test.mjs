// The people who open a published talk see it on the background its slate has, and a talk of one or two notes plays on the live
// stage. Each test publishes as the page does (what it sends is what an open slate exports: `opened`, held to the real canvas in
// same-copy.test.mjs), reads what a visitor is sent, and plays that.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/published-backdrop.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { meteor } from './meteor-stubs.mjs'
import { missing, openHarness } from './lib/lift-harness.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { presetContainerStyle } from '../web/app/imports/api/common/slateBackground.mjs'
import { publishedLook } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { stageSurface } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { PLAYER_SLATE_FIELDS, playerSlate, playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Meteor } = await import('meteor/meteor')
globalThis.Meteor = Meteor
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { Slates } = await import('../web/app/imports/api/common/models.js')

const { db } = meteor
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="n0"><text>Note 1</text></g></svg>'
const turn3d = (on) => { process.env.SLATEBOX_3D = on ? '1' : '0'; Meteor.settings.public = { ...Meteor.settings.public, solids: { on } } }
const note = (k, more = {}) => ({ options: { id: `n${k}`, text: `Note ${k + 1}`, xPos: k * 380, yPos: 0, width: 270, height: 170, shape: 'roundedrectangle', vectorPath: 'roundedrectangle', backgroundColor: '#cfe8ff', foregroundColor: '#222222', fontSize: 24, opacity: 1, ...more }, relationships: { associations: [] } })
const slateOf = (count, containerStyle, more) => ({ options: { name: 'Plan', ...(containerStyle && { containerStyle }) }, nodes: Array.from({ length: count }, (_, k) => note(k, more)) })
const BACKDROP = {
  backgroundColor: '#f7f2e9', backgroundColorAsGradient: true, backgroundGradientType: 'linear', backgroundGradientAngle: 160, backgroundGradientStrategy: 'horizontal', backgroundGradientColors: ['#f7f2e9', '#eadfcb', '#c9d8e8'],
  backgroundGradientStops: [{ offset: 0, color: '#f7f2e9' }, { offset: 0.35, color: '#eadfcb', opacity: 0.8 }, { offset: 1, color: '#c9d8e8' }],
  backgroundGlows: [{ x: 40, y: -30, radius: 600, color: '#ffd27a', opacity: 0.6 }, { x: 1400, y: 500, radius: 420, color: '#7ab8ff', opacity: 0.45 }], backgroundGrain: { opacity: 0.08, frequency: 0.7, seed: 12 },
}
const TEAM = { background: { activeType: 'color', colorValue: '#12324a' } }
/** What the page sends of a slate it has open: the canvas names what a note was stored without, and the background it opened on. */
const opened = (slate, team = null) => ({
  options: { ...slate.options, containerStyle: slate.options.containerStyle ?? presetContainerStyle(team) },
  nodes: slate.nodes.map(({ options, relationships }) => ({ options: { rotate: { rotationAngle: 0 }, fontFamily: 'Arial, sans-serif', textXAlign: 'center', textYAlign: 'middle', textOffset: { x: 0, y: 0 }, textOpacity: 1, isLocked: false, ...options, shapeHint: options.shape }, relationships })),
})
const layoutOf = ({ nodes }) => ({ nodes: nodes.map(({ options: o }) => ({ nodeId: o.id, description: o.text, metrics: { bbox: { x: o.xPos, y: o.yPos, width: o.width, height: o.height }, rotation: 0 }, childrenNodes: [] })) })
/**
 * The slate stored, published by its maker, and what a visitor is sent. sent: what the page has, where that is not what is stored.
 * saved: the notes stored by the time of Publish, where the talk was made with others (then its copy is the page's own).
 */
async function published(slate, { team = null, sent = opened(slate, team), on = true, saved = null } = {}) {
  turn3d(on)
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  if (team) await db.organizationSettings.insertOne({ _id: 'style', orgId: 'A', type: 'preset', intentionId: 'default', value: team })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { ...slate.options, isPublic: true, isPrivate: false }, nodes: slate.nodes })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const { viewpoints, direction, style } = await db.slatePresentations.findOne({})
  if (saved) await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: saved } })
  assert.ok(await meteor.call('presentations.publish', { userId: 'own' }, { marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layoutOf(sent), viewpoints, ...(direction && { direction, style }), slateJSON: JSON.stringify(sent) }))
  const row = JSON.parse(JSON.stringify((await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation))
  return { row, look: publishedLook(row), slate: row.slateJSON ? JSON.parse(row.slateJSON) : null, directed: Array.isArray(direction?.steps) }
}

test('a visitor is sent the background the slate has: its color, gradient, glows and grain', async () => {
  for (const count of [5, 14]) {
    const { look, slate, directed } = await published(slateOf(count, BACKDROP))
    assert.ok(directed, 'a talk with a direction, as every one of three notes or more')
    assert.deepEqual(slate?.options.containerStyle, BACKDROP)
    assert.equal(look.background, '#f7f2e9')
    assert.equal(stageSurface(look.deck, slate), '#f7f2e9')
  }
})

test('with 3D off a visitor is sent the background too, as far as a copy has it there', async () => {
  const { look, slate } = await published(slateOf(5, BACKDROP), { on: false })
  const { backgroundGradientStops, backgroundGlows, backgroundGrain, ...plain } = BACKDROP
  assert.deepEqual(slate?.options.containerStyle, plain)
  assert.equal(look.background, '#f7f2e9')
})

test('Publish reads every field of a slate its copy is made of', async () => {
  const whole = slateOf(5, BACKDROP)
  Object.assign(whole.options, { viewPort: { width: 40000, height: 30000 }, style: { id: 'blueprint', v: 5 }, space3d: { v: 1, unit: 'mm', scale: 1 } })
  const { row } = await published(whole)
  assert.equal(row.slateJSON, playerSlateCopy(whole, { solids: true }))
  // and a field the copy takes from now on is one of them
  const asked = new Set(), watched = (path, value) => new Proxy(value, { get: (own, key) => { if (typeof key === 'string') asked.add(path + key); return own[key] } })
  playerSlate({ nodes: whole.nodes, options: watched('options.', whole.options) }, { solids: true })
  assert.ok(asked.size > 3)
  const parts = Object.keys(PLAYER_SLATE_FIELDS)
  assert.deepEqual([...asked].filter((field) => !(field in PLAYER_SLATE_FIELDS) && !parts.some((part) => part.startsWith(`${field}.`))), [])
})

test('of the slate before its first style Publish reads two fields, and they are enough: the copy is the one the whole slate makes', async () => {
  const rows = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/published-rows/2.78.0.json.gz', import.meta.url))))
  for (const name of ['in stage', 'in voyage']) {
    const { slate } = rows[name]
    turn3d(true); meteor.resetDb()
    await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', options: slate.options, nodes: slate.nodes })
    const read = await Slates.findOneAsync({ shareId: 'planShare' }, { fields: PLAYER_SLATE_FIELDS }), copy = playerSlateCopy(read)
    assert.ok(slate.options.styleOriginal.nodes[0].options.text !== undefined && read.options.styleOriginal.nodes[0].options.text === undefined, `${name}: no words of that slate are read`)
    assert.equal(copy, playerSlateCopy(slate), name)
    assert.ok(JSON.parse(copy).nodes.filter(({ options }) => options.styleStep).length > 10 && !copy.includes('styleOriginal'), `${name}: what the style made for its own steps is marked, and why is not said`)
  }
})

test('a slate stored without a background is published on the one it opens with: its team\'s, or white', async () => {
  for (const count of [2, 5]) for (const [team, color] of [[null, '#ffffff'], [TEAM, '#12324a']]) {
    const { look, slate } = await published(slateOf(count), { team })
    assert.equal(slate?.options.containerStyle.backgroundColor, color, `${count} notes`)
    assert.equal(look.background, color)
  }
  // the canvas has another by now, which is not saved: that is the one the maker sees, and the drawing has it
  assert.equal((await published(slateOf(2), { sent: opened(slateOf(2, { backgroundColor: '#d32f2f' })) })).look, null)
})

test('a background that names no color is on white, as on its canvas, and keeps its gradient', async () => {
  const { backgroundColor, ...nameless } = BACKDROP
  for (const count of [2, 5]) {
    const slate = slateOf(count, nameless), { look, slate: copy } = await published(slate, { team: TEAM })
    assert.deepEqual(copy?.options.containerStyle, { backgroundColor: '#ffffff', ...nameless }, `${count} notes`)
    assert.equal(look?.background, '#ffffff')
    // the canvas may send it with the white it shows
    const { look: same } = await published(slate, { team: TEAM, sent: opened(slateOf(count, { backgroundColor: '#ffffff', ...nameless })) })
    assert.equal(same?.background, '#ffffff')
  }
  // a note the save has not yet brought: the page's own copy goes by the same rule
  const { slate: copy } = await published(slateOf(5, nameless), { saved: slateOf(4).nodes })
  assert.deepEqual([copy?.nodes.length, copy?.options.containerStyle], [5, { backgroundColor: '#ffffff', ...nameless }])
})

test('a copy sent without a background gets the saved slate\'s own, not the team\'s', async () => {
  const sent = opened(slateOf(5, BACKDROP))
  delete sent.options.containerStyle
  const { slate } = await published(slateOf(5, BACKDROP), { team: TEAM, sent, saved: slateOf(4).nodes })
  assert.deepEqual([slate?.nodes.length, slate?.options.containerStyle], [5, BACKDROP])
})

for (const [what, slate] of [
  ['a slate stored without a background, as an import is', slateOf(2)], ['a single note of one', slateOf(1)],
  ['rounded notes stored without the name the canvas gives their shape', slateOf(2, { backgroundColor: '#ffffff' })],
  ['notes with gradients, shadows and lines of their own', slateOf(2, { backgroundColor: '#ffffff' }, { fillGradient: { type: 'linear', angle: 45, stops: [{ offset: 0, color: '#ff3355' }, { offset: 1, color: '#2244ff' }] }, elevation: 'e3', textLines: [{ fontSize: 30, weight: 700 }] })],
]) test(`a talk of one or two notes plays on the stage: ${what}`, async () => {
  const { look, slate: copy } = await published(slate)
  assert.equal(look?.stage, true)
  assert.deepEqual(copy.nodes.map(({ options }) => options.id), slate.nodes.map(({ options }) => options.id))
})

test('a note added just before Publish plays on the stage with the others, saved by then or not', async () => {
  const before = slateOf(1, { backgroundColor: '#ffffff' }), now = slateOf(2, { backgroundColor: '#ffffff' })
  for (const [what, stored] of [['saved', now], ['not saved yet', before]]) {
    const { look, slate } = await published(stored, { sent: opened(now) })
    if (what === 'saved') { assert.equal(look?.stage, true, what); assert.equal(slate.nodes.length, 2, what) }
    else if (look) assert.equal(slate.nodes.length, 2, 'never without it')
  }
})

test('a change of the background a visitor would see is a difference, and one they would not is none', async () => {
  const on = { backgroundColor: '#ffffff', backgroundColorAsGradient: true, backgroundGradientType: 'linear', backgroundGradientColors: ['#ffffff', '#224466'] }
  for (const [stored, sent, stage] of [
    [on, { ...on, backgroundGradientType: 'radial' }, false], [on, { ...on, backgroundGradientColors: ['#ffffff', '#224467'] }, false], [on, { ...on, backgroundGradientAngle: 90 }, false], [on, { ...on, backgroundColorAsGradient: false }, false],
    [{ backgroundColor: '#ffffff' }, { backgroundColor: '#ffffff', backgroundGrain: { opacity: 0.1 } }, false],
    [on, on, true], [{ ...on, backgroundColorAsGradient: false }, { backgroundColor: '#ffffff' }, true],
  ]) assert.equal(Boolean((await published(slateOf(2, stored), { sent: opened(slateOf(2, sent)) })).look), stage, JSON.stringify([stored, sent]))
})

const skip = browserSkip(missing)
let harness = null
after(async () => { await harness?.close() })
test('and the stage draws it: what a visitor is sent has its gradient, both glows and the grain on the screen, wide and on a phone', { skip, timeout: 180000 }, async () => {
  const { look, slate } = await published(slateOf(5, BACKDROP))
  harness = await openHarness({ talks: { published: { slate, deck: look.deck, step: 0 } } })
  for (const box of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const tab = await harness.page(box)
    try {
      await tab.evaluate(() => window.play('published', { lift: false }))
      await tab.waitForFunction(() => document.querySelectorAll('[data-sb-backdrop] > *').length > 0, null, { timeout: 15000 })
      const seen = await tab.evaluate(() => {
        const svg = document.querySelector('.sbp-canvas svg')
        let laid = ''
        for (let el = svg; el && !laid; el = el.parentElement) { const { backgroundImage } = getComputedStyle(el); if (backgroundImage !== 'none') laid = backgroundImage }
        return { ground: document.querySelector('.sbp-host').style.background, linear: /linear-gradient\(160deg/.test(laid), grain: /url\(.?data:image\/svg/.test(laid), glows: svg.querySelectorAll('[data-sb-backdrop] > *').length }
      })
      assert.deepEqual(seen, { ground: 'rgb(247, 242, 233)', linear: true, grain: true, glows: 2 })
    } finally { await tab.context().close() }
  }
})
