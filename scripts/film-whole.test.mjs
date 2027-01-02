// What a step of a presentation names stands whole in the video's picture, from the moment its move lands until the next one sets out,
// in a wide, a tall and a square video: every presentation Slatebox has, and a tower of parts whose scenes were set by hand.
//   And what somebody had in view in a scene set by hand is in view in every shape: the speaker's film. (All the others, in every place a
// person can set a scene: film-hand-1 to 4.)
//   Run by itself: node --import ./scripts/one-engine.mjs --test scripts/film-whole.test.mjs
//   FILM_WHOLE_OUT=dir: the last picture of every step there, and where everything stood.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { SHAPES, drawn, openStands, setByHand, skip } from './lib/film-stands.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { settledView, stepForScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { laidFor } from '../web/app/imports/ui/components/presentations/video/room.mjs'
import { thingsOf } from '../web/app/imports/ui/components/presentations/sceneFrame.mjs'

const OUT = process.env.FILM_WHOLE_OUT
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

const told = []
let site = null, tab = null
before(async () => {
  if (skip) return
  site = await openStands()
  tab = site.tab
}, { timeout: 180000 })
after(async () => { await site?.close(); if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/stands.json`, JSON.stringify(told)) } })

/** What of its things is not whole at some moment of a step, of all that is whole in its wide video as it lands: whoever made the presentation may have gone into the drawing there, and then it is meant. */
async function cut(name, row) {
  const out = [], inWide = new Map()
  for (const shape of SHAPES) {
    const { steps, flat } = await tab.evaluate(([row, shape]) => window.stands(row, shape), [row, shape])
    assert.equal(flat, false, `${name}, ${shape}: this browser shows its 3D`)
    for (const [k, { step, end, at }] of steps.entries()) {
      const set = Boolean(row.deck.steps[step].lift?.set), things = new Set(thingsOf(at[0].notes.map(({ id, box }) => ({ id, ...box })), set).map((one) => one.id))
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

// (the floor is not the point: for a whole one the camera went so far back that these were half to four fifths as large)
const LARGE = { 'eight-blocks-by-the-water': { 3: 0.155 }, 'murmur-one': { 6: 0.283 }, 'zero-trust-explained': { 1: 0.131, 2: 0.121 } }
test('the camera does not go far back to keep a floor whole: what stands on it is as large as without', { skip, timeout: 200000 }, async (t) => {
  for (const [name, steps] of Object.entries(LARGE)) {
    const seen = (await tab.evaluate(([row, shape]) => window.stands(row, shape), [drawn([...LIBRARY_TALKS, ...CATALOG_DECKS].find(({ slug }) => slug === name)), 'tall'])).steps
    for (const [step, least] of Object.entries(steps)) {
      const { notes } = seen.find((one) => one.step === Number(step)).at[0], things = thingsOf(notes.map(({ id, box }) => ({ id, ...box }))).map(({ id }) => notes.find((one) => one.id === id)), high = Math.max(...things.map((r) => r.bottom - r.top))
      t.diagnostic(`${name}, step ${step}: ${high.toFixed(3)} of ${things.length}`)
      assert.ok(high >= least, `${name}, step ${step}: the largest thing is ${high.toFixed(3)} of the picture's height, and was ${least}`)
    }
  }
})

// (words on the floor things stand on, on a card behind them, and on the map round them: an edge took them out of the picture, and nobody was told)
const WRITTEN = { 'zero-trust-explained': { 7: ['Governance', 'Automation and Orchestration', 'Visibility and Analytics', 'Data'] }, 'lapsus-how-a-breach-happens': { 7: ['Approve?'] }, 'lantern-field-saturday': { 7: ['Gate A', 'Gate B', 'Gate C'] }, 'the-short-road-is-the-slow-one': { 3: ['86 km'] }, 'nist-csf-2-in-10-minutes': { 11: ['1', '2', '3', '4'] } }
test('words the step shows beside what it names are in a tall and a square picture too, large enough for a phone, or whoever makes the video is told', { skip, timeout: 400000 }, async (t) => {
  const lost = [], known = new Set()
  let looked = 0
  for (const entry of [...LIBRARY_TALKS, ...CATALOG_DECKS]) {
    const row = drawn(entry), said = async (shape) => new Map((await tab.evaluate(([row, shape]) => window.said(row, shape), [row, shape])).map((one) => [one.step, one])), wide = await said('wide')
    for (const shape of ['tall', 'square']) for (const [step, { own, lit, missing, notes }] of await said(shape)) {
      const named = missing.join(' '), meant = new Set(wide.get(step).notes.filter(({ id }) => lit === 'all' || lit.map(String).includes(id)).map(({ id }) => id).filter((id) => !own.map(String).includes(id) && wide.get(step).notes.every((one) => one.id !== id || isIn(one))))
      const must = WRITTEN[entry.slug]?.[step] ?? []
      if (shape === 'tall') for (const text of must) { const some = notes.filter((one) => one.text === text); known.add(text); if (!some.length || !some.every((one) => isIn(one) && !one.gone && one.type >= 0.026)) lost.push(`${entry.slug}, tall, step ${step}: ${text} is not there, or too small`) }
      // (a card further on, cut by the edge, that the wide picture of the step has not: it came in when its words alone were looked at)
      if (entry.slug === 'retrieval-practice-in-10-minutes' && shape === 'square' && step === 4) for (const one of notes) if (one.text === 'Day 6') { known.add('not Day 6'); if (!one.gone && isIn(one)) lost.push('retrieval, square, step 4: Day 6 is in the picture, and not in the wide one') }
      for (const one of notes) if (meant.has(one.id)) { looked += 1; if ((one.gone || !isIn(one)) && !named.includes(one.text.replace(/\s+/g, ' ').trim().slice(0, 30))) lost.push(`${entry.slug}, ${shape}, step ${step}: nobody is told that ${one.text} is not whole there`) }
    }
  }
  t.diagnostic(`${looked} looked at`)
  assert.deepEqual([...new Set(lost)], []); assert.ok(looked > 200, `${looked}`); assert.equal(known.size, 14)
})

const firstLight = JSON.parse(readFileSync(new URL('../docs/examples/first-light/first-light.json', import.meta.url), 'utf8'))
for (const shape of ['wide', 'tall', 'phone', 'square']) test(`no edge cuts the words a step has of its own, ${shape}: every presentation, and First light with its timetable`, { skip, timeout: 400000 }, async (t) => {
  const over = []
  let looked = 0
  for (const [name, row] of [['first-light', firstLight], ...[...LIBRARY_TALKS, ...CATALOG_DECKS].map((entry) => [entry.slug, drawn(entry)])]) {
    const seen = await tab.evaluate(([row, shape]) => window.words(row, shape), [row, shape])
    looked += seen.looked; over.push(...seen.over.map((one) => `${name}, ${one}`))
  }
  t.diagnostic(`${looked} looked at`)
  assert.deepEqual(over, []); assert.ok(looked > 200, `${looked}`)
})

test('what somebody had in view in a scene set by hand is in view in every shape: the speaker', { skip, timeout: 120000 }, async () => {
  const hands = []
  assert.deepEqual(await setByHand(tab, 'speaker', tower(), hands, OUT), [])
  assert.equal(hands.length, 4)
})
