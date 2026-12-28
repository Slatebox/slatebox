// Four of the library's presentations say numbers that their drawing keeps: a bar as long as its share, a time on the
// floor it reached, a coin for three riders, a stem as tall as the people who asked. (The rules for all of them are in
// present-shapes.test.mjs.)
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
const { applyPlanToJSON } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))

const talk = (slug) => { const { slate, deck } = LIBRARY_TALKS.find((one) => one.slug === slug).build(applyPlanToJSON); return { deck, notes: new Map(slate.nodes.map(({ options }) => [options.id, options])), at: (id) => deck.steps.find((step) => step.id === id) } }
const shownOn = ({ deck }, id) => deck.steps.filter((step) => !step.hide.includes(id)).map((step) => step.id)
const named = ({ notes }, match) => [...notes.values()].filter(({ id }) => match.test(id))

test('the price of a speaker: four bars as long as their share, 100% in all, and the same numbers beside the parts in 3D', () => {
  const speaker = talk('murmur-one'), shares = named(speaker, /^cost-pct-/).map(({ text }) => parseInt(text, 10)), bars = named(speaker, /^cost-\d$/)
  assert.equal(shares.reduce((a, b) => a + b), 100)
  bars.forEach(({ width }, i) => assert.ok(Math.abs(width / shares[i] - bars[0].width / shares[0]) < 0.05, `bar ${i}`))
  const share = Object.fromEntries(named(speaker, /^cost-name-/).map(({ text }, i) => [text, `${shares[i]}%`]))
  for (const [id, name] of [['driver', 'Driver'], ['board', 'Board']]) assert.equal(speaker.notes.get(`n-${id}`).text, share[name])
  assert.equal(Math.max(...shares), parseInt(speaker.notes.get('n-board').text, 10), 'the board is the largest part')
  assert.deepEqual([shownOn(speaker, 'n-driver'), shownOn(speaker, 'n-board')], [['driver'], ['board']], 'a number is there while its part is alone')
})

test('the tower is the speaker: each part of the kit stands in it once, under a cover no other part comes out of', () => {
  const speaker = talk('murmur-one'), kit = named(speaker, /^(grille|cone|lens|board|cell|base)$/).map(({ id }) => id)
  assert.equal(kit.length, 6)
  for (const id of kit) assert.ok(speaker.notes.has(`up-${id}`), id)
  for (const step of ['driver', 'board', 'battery']) assert.ok(speaker.at(step).hide.includes('up-grille'), `${step}: the cover is off`)
  assert.ok(!speaker.at('battery').hide.includes('out-0') && speaker.at('whole').hide.includes('out-0'), 'the cells come out on their own step and are in again after it')
})

test('the outage: the times go down the building in order, each on the floor it reached and the same as on the ruler', () => {
  const outage = talk('forty-seven-minutes'), minutes = (text) => { const [h, m] = text.split(':').map(Number); return h * 60 + m }
  const times = ['roof', 'hall', 'app'].map((id) => outage.notes.get(`at-${id}`))
  const ruler = named(outage, /^time-at-/).map(({ text }) => text)
  for (const { id, text } of times) assert.ok(ruler.includes(text), `${id}: ${text}`)
  assert.deepEqual(times.map(({ text }) => minutes(text)), times.map(({ text }) => minutes(text)).sort((a, b) => a - b))
  assert.equal(Math.max(...ruler.map(minutes)) - minutes(outage.notes.get('at-app').text), 47, 'checkout was down as long as the name says')
  times.forEach((o, i) => { const floor = outage.notes.get(`floor-${['roof', 'hall', 'app'][i]}`); assert.ok(o.xPos >= floor.xPos && o.xPos + o.width <= floor.xPos + floor.width && o.yPos >= floor.yPos && o.yPos + o.height <= floor.yPos + floor.height, `${o.id} lies on its floor`) })
})

test('the station: a number on each pile is three times its coins, and the words say the largest', () => {
  const station = talk('three-plans-one-station')
  for (const id of ['gates', 'stairs', 'plat', 'street']) assert.equal(station.notes.get(`lost-n-${id}`).text, String(named(station, new RegExp(`^lost-${id}-\\d+$`)).length * 3), id)
  for (const [step, id] of [['stair', 'stairs'], ['gates', 'gates']]) assert.match(station.notes.get(`${step}-words`).text, new RegExp(`^${station.notes.get(`lost-n-${id}`).text} `), step)
  assert.equal(named(station, /^sign-\d$/).length, 3)
  assert.deepEqual(shownOn(station, 'new-sign'), ['close'], 'the sign that puts it right is new at the end')
})

test('the garden: a stem is as tall as the people who asked, its number stands beside it, and the roots lie under every bed', () => {
  const garden = talk('what-we-grow-in-2027')
  for (const id of ['voice', 'meal', 'share']) {
    assert.equal(garden.notes.get(`n-${id}`).text, String(Math.round(garden.notes.get(`stem-${id}`).solidThickness / 1.05)), id)
    assert.deepEqual(shownOn(garden, `n-${id}`), [id])
  }
  const tops = named(garden, /^(well|root-|tap-)/).filter(({ text }) => !text).map((o) => (o.solidBase || 0) + (o.solidThickness || 0)), beds = named(garden, /^bed-q\d$/)
  assert.equal(beds.length, 4)
  assert.ok(tops.length > 6 && Math.max(...tops) <= Math.min(...beds.map((o) => o.solidBase)), 'under the ground')
  for (const bed of beds) assert.ok(garden.at('roots').hide.includes(bed.id), 'the ground is taken off to see them')
})
