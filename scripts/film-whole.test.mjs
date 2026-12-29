// What a step of a presentation names stands whole in the video's picture, from the moment its move lands until the next one sets out,
// in a wide, a tall and a square video: every presentation Slatebox has, and a tower of parts whose scenes were set by hand.
//   And what somebody had in view in a scene set by hand is in view in every shape: the speaker's film, and Slatebox's own presentations
// with every scene set by hand, near and far, in the middle and aside. As soon as the camera is there, and on its way about a second later at the most (1.25).
//   Run by itself: node --import ./scripts/one-engine.mjs --test scripts/film-whole.test.mjs
//   FILM_WHOLE_OUT=dir: the last picture of every step there, and where everything stood.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { missing, openTimedPage } from './lib/timed-page.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { drawnDeck } from '../web/app/server/library/catalog-decks.mjs'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { settledView, stepForScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { laidFor } from '../web/app/imports/ui/components/presentations/video/room.mjs'
import { thingsOf } from '../web/app/imports/ui/components/presentations/sceneFrame.mjs'

const OUT = process.env.FILM_WHOLE_OUT, SHAPES = ['wide', 'tall', 'square']
const ui = (path) => JSON.stringify(fileURLToPath(new URL(`../web/app/imports/ui/components/presentations/${path}`, import.meta.url)))
const ENTRY = `
import { openFilm } from ${ui('video/make.mjs')}
import { saysItself } from ${ui('presentationBake.mjs')}
let film = null
/** For each step of the film: which one it is, and what it is about at each quarter of a second it stands. */
window.stands = async (row, shape) => {
  film?.close()
  film = await openFilm({ deck: row.deck, slateJSON: row.slateJSON, name: 't', told: row.showNarrative !== false && !saysItself(row.deck) ? row.viewpoints?.map(({ narrative }) => narrative) : null }, shape, { closing: false })
  const { steps } = film.plan.timetable
  return { flat: film.flat, steps: steps.map(({ from, to }, k) => {
    const end = (steps[k + 1]?.from ?? film.plan.closes) - 0.05, at = [to + 0.001]
    while (at.at(-1) + 0.25 < end) at.push(at.at(-1) + 0.25)
    if (end > to) at.push(end)
    const way = []
    if (row.deck.steps[film.from[k]].lift?.set) for (let second = from + 0.05; second < to; second += 0.1) { film.show(second); way.push({ second, notes: film.stands(second, k) }) }
    return { step: film.from[k], end, to, way, at: at.map((second) => ({ second, notes: film.stands(second) })) }
  }) }
}
/** The picture of a second; and whether one plain color is all there is where these stand (shares of it: left, top, right, bottom). */
window.last = async (second, at) => {
  const canvas = await film.ready(second), jpeg = canvas.toDataURL('image/jpeg', 0.8)
  if (!at) return { jpeg, plain: false }
  const small = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), ink = small.getContext('2d')
  ink.drawImage(canvas, at[0] * canvas.width, at[1] * canvas.height, (at[2] - at[0]) * canvas.width, (at[3] - at[1]) * canvas.height, 0, 0, 64, 64)
  const { data } = ink.getImageData(0, 0, 64, 64), spans = [0, 1, 2].map((c) => { let low = 255, high = 0; for (let i = c; i < data.length; i += 4) { low = Math.min(low, data[i]); high = Math.max(high, data[i]) } return high - low })
  return { jpeg, plain: Math.max(...spans) < 24 }
}
window.isReady = true
`
const drawn = (entry) => { const { deck, slate } = drawnDeck(entry, applyPlanToJSON).content(); return { ...deck, slateJSON: playerSlateCopy(slate, { solids: true, designs: true }) } }
/** The speaker's tower as somebody set it: close by from one side, then all of it with much room beside it. */
function tower() {
  const row = drawn(LIBRARY_TALKS.find(({ slug }) => slug === 'murmur-one')), step = row.deck.steps.find(({ id }) => id === 'tower'), by = { move: 'stand', look: 'day', lens: 0.35, set: true }
  const scenes = [{ ...by, turn: -34, tilt: 68, near: 2.2, x: 0.56, y: 0.06 }, { ...by, turn: 26, tilt: 58, near: 0.95, x: 0.45, y: -0.32 }]
  return { ...row, deck: { ...row.deck, steps: scenes.map((lift, k) => ({ ...step, sid: `t${k}`, lift })) }, viewpoints: null }
}
const AIR = 0.004, isIn = (r) => r.left >= -AIR && r.right <= 1 + AIR && r.top >= -AIR && r.bottom <= 1 + AIR
/** Steps that say themselves what a phone shows of them (kit.mjs phoneSee): that, and no more, is what a tall video of them is about. */
const TALL = { 'what-we-grow-in-2027': { 1: /^bed-q[23]$/, 8: /^bed-q[23]$/ } }
test('in 3D in a tall video a phone in the hand reads every line over the drawing: 28 pixels of 1080 at least, and none runs out of the picture', () => {
  const pen = { font: '', measureText: (text) => ({ width: String(text).length * 9 }) }
  let lines = 0
  for (const entry of [...LIBRARY_TALKS, ...CATALOG_DECKS]) {
    const { deck, slateJSON } = drawn(entry), notes = (typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON).nodes, by = new Map(notes.map(({ options }) => [String(options.id), options]))
    const { page, by: pixels, inset, words, steps, lifts, deck: { steps: played } } = laidFor({ deck, notes, told: null, pen }, 'tall')
    for (const [k, step] of played.entries()) if (lifts[k]) {
      const view = settledView(stepForScreen(step, page), { aspect: page.w / page.h, height: page.h, inset, over: words[k], calm: true })
      for (const id of (steps[k].own ?? []).map(String).filter((one) => step.phone.place[one] && /\p{L}/u.test(by.get(one).text))) {
        const { fontSize, width } = by.get(id), { x } = step.phone.place[id]; lines += 1
        assert.ok((fontSize * page.h * pixels) / view.height >= 27.9, `${entry.slug}, step ${k}: ${by.get(id).text} is ${(fontSize * page.h * pixels) / view.height} high`)
        assert.ok(x >= view.x - 1 && x + width <= view.x + view.width + 1, `${entry.slug}, step ${k}: ${by.get(id).text} runs out of the picture`)
      }
    }
  }
  assert.ok(lines >= 90, `${lines}`)
})

const skip = missing, told = []
let site = null, tab = null
before(async () => {
  if (skip) return
  site = await openTimedPage({ entry: ENTRY, faces: true, launch: { channel: 'chrome' } }).catch(() => openTimedPage({ entry: ENTRY, faces: true }))
  tab = await site.page({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 })
}, { timeout: 180000 })
after(async () => { await site?.close(); if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/stands.json`, JSON.stringify(told)) } })

/** What of its things is not whole at some moment of a step, of all that is whole in its wide video as it lands: whoever made the presentation may have gone into the drawing there, and then it is meant. */
async function cut(name, row) {
  const out = [], inWide = new Map()
  for (const shape of SHAPES) {
    const { steps, flat } = await tab.evaluate(([row, shape]) => window.stands(row, shape), [row, shape])
    assert.equal(flat, false, `${name}, ${shape}: this browser shows its 3D`)
    for (const [k, { step, end, at }] of steps.entries()) {
      const set = Boolean(row.deck.steps[step].lift?.set), things = new Set(thingsOf(at[0].notes.map(({ id, box }) => ({ id, ...box }))).map((one) => one.id))
      if (shape === 'wide') inWide.set(step, new Set(at[0].notes.filter(isIn).map(({ id }) => id)))
      for (const { second, notes } of at) {
        const lost = notes.filter((one) => things.has(one.id) && !isIn(one) && inWide.get(step).has(one.id) && (shape !== 'tall' || !TALL[name]?.[step] || TALL[name][step].test(one.id)))
        if (lost.length) { out.push(`${shape}, step ${step} at ${second.toFixed(2)} s: ${lost.slice(0, 4).map((r) => `${r.id} ${[r.left, r.right, r.top, r.bottom].map((v) => Math.round(100 * v)).join(' ')}`).join('; ')}${lost.length > 4 ? ` and ${lost.length - 4} more` : ''}`); break }
      }
      told.push({ name, shape, k, step, set, things: things.size, named: at[0].notes.length, first: at[0].notes, last: at.at(-1).notes })
      // (and it is drawn there: what stands by the numbers and isn't seen in the picture is no use to anybody)
      const all = at.at(-1).notes.filter(isIn), where = all.length ? [Math.min(...all.map((r) => r.left)), Math.min(...all.map((r) => r.top)), Math.max(...all.map((r) => r.right)), Math.max(...all.map((r) => r.bottom))].map((v) => Math.min(1, Math.max(0, v))) : null
      const { jpeg, plain } = await tab.evaluate(([t, box]) => window.last(t, box), [end, where])
      if (plain) out.push(`${shape}, step ${step}: nothing is drawn where ${all.length} things are said to stand`)
      if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${name}-${shape}-${String(k).padStart(2, '0')}.jpg`, Buffer.from(jpeg.split(',')[1], 'base64')) }
    }
  }
  return out
}
test('a tower of parts whose scenes were set by hand is whole in every shape for as long as its step stands', { skip, timeout: 120000 }, async () => {
  assert.deepEqual(await cut('tower', tower()), [])
  // (all of it is looked at: from its foot to its top, whole in wide in the second scene)
  for (const shape of ['tall', 'square']) { const last = told.find((one) => one.name === 'tower' && one.shape === shape && one.k === 1); assert.equal(last.things, 2); assert.ok(last.last.find(({ id }) => id === 'up-grille') && last.last.every(isIn), shape) }
})
for (const entry of [...LIBRARY_TALKS, ...CATALOG_DECKS]) test(`${entry.slug}: what each step names stands whole in the video, wide, tall and square`, { skip, timeout: 240000 }, async () => {
  assert.deepEqual(await cut(entry.slug, drawn(entry)), [])
})

/** All of what a step is about, as one rectangle, and how much of that is in the picture. */
const aboutOf = (notes) => { const things = new Set(thingsOf(notes.map(({ id, box }) => ({ id, ...box }))).map(({ id }) => id)), all = notes.filter(({ id }) => things.has(id)); return all.length ? { left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)) } : null }
const partIn = (r, { left = 0, top = 0, right = 1, bottom = 1 } = {}) => (Math.max(0, Math.min(r.right, right) - Math.max(r.left, left)) * Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, top))) / ((r.right - r.left) * (r.bottom - r.top))
/** Of every step set by hand: how much of what it is about each shape shows, against the wide one. → what is missing; looked: every number */
async function setByHand(name, row, looked) {
  const out = [], wide = new Map()
  for (const shape of SHAPES) {
    const { steps, flat } = await tab.evaluate(([row, shape]) => window.stands(row, shape), [row, shape])
    assert.equal(flat, false, `${name}, ${shape}: this browser shows its 3D`)
    for (const { step, to, end, way, at } of steps) {
      const first = row.deck.steps[step].lift?.set && at[0].notes.length ? aboutOf(at[0].notes) : null
      if (!first) continue
      if (shape === 'wide') { wide.set(step, partIn(first)); continue }
      // (whoever set it looked at something else)
      if (!(wide.get(step) >= 0.3)) continue
      const goes = first.right - first.left <= 0.94 && first.bottom - first.top <= 0.94, asked = 0.9 * (goes ? 1 : wide.get(step)), shares = at.map(({ second, notes }) => [second, partIn(aboutOf(notes))]), least = shares.reduce((a, b) => (b[1] < a[1] ? b : a))
      const late = way.filter(({ notes }) => partIn(aboutOf(notes)) < asked).length / 10
      looked.push({ name, shape, step, wide: wide.get(step), least: least[1], asked, late, lift: row.deck.steps[step].lift, first })
      if (least[1] < asked) out.push(`${shape}, step ${step} at ${least[0].toFixed(2)} s: ${Math.round(100 * least[1])} % in the picture, ${Math.round(100 * wide.get(step))} % in the wide one`)
      if (late > 1.25) out.push(`${shape}, step ${step}: it is not there until ${late.toFixed(1)} s into the camera's way`)
      if (OUT && shape !== 'wide') { const { jpeg } = await tab.evaluate((t) => window.last(t), (to + end) / 2); mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/hand-${name}-${shape}-${String(step).padStart(2, '0')}.jpg`, Buffer.from(jpeg.split(',')[1], 'base64')) }
    }
  }
  return out
}
/** Slatebox's own presentation with each of its scenes set by hand: near or far, in the middle or aside, one after the other. */
const HANDS = [{ near: 1 }, { near: 2.2, x: 0.56, y: 0.06 }, { near: 0.95, x: 0.45, y: -0.32 }, { near: 1.6, x: -0.35 }, { near: 0.7, x: -0.5, y: 0.3 }, { near: 1.3, y: -0.25 }, { near: 1.9, x: -0.44, y: -0.27 }]
const byHand = (entry, turn) => { const row = drawn(entry); let k = turn; return { ...row, deck: { ...row.deck, steps: row.deck.steps.map((step) => (step.lift ? { ...step, lift: { ...step.lift, set: true, ...HANDS[(k += 1) % HANDS.length] } } : step)) } } }
const hands = []
test('what somebody had in view in a scene set by hand is in view in every shape: the speaker', { skip, timeout: 120000 }, async () => {
  assert.deepEqual(await setByHand('speaker', tower(), hands), [])
  assert.equal(hands.length, 4)
})
for (const [turn, entry] of LIBRARY_TALKS.entries()) test(`${entry.slug} with every scene set by hand: what was in view is in view in every shape`, { skip, timeout: 240000 }, async () => {
  assert.deepEqual(await setByHand(entry.slug, byHand(entry, turn), hands), [])
})
test('and enough of them were looked at', { skip }, () => {
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/hands.json`, JSON.stringify(hands)) }
  assert.ok(hands.length >= 40, `${hands.length} scenes`)
})
