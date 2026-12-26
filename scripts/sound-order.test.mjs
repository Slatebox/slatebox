// What plays is picked by the words of the mood (music-order.mjs): different moods get different instruments, tempo and key,
// and the direction around them is the same for all of them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { COLORS, colorOf, KEYS, orderOf, planOf } from '../web/app/imports/api/common/music-order.mjs'
import { musicOrder, musicPlan, readWish, VIBES } from '../web/app/imports/api/common/music-wish.mjs'
import { wordOf } from '../web/app/imports/api/common/music-words.mjs'
import { RECIPES } from '../web/app/imports/ui/components/presentations/sound/bank.mjs'
import { FIRST_LIGHT } from '../web/app/imports/ui/components/presentations/sound/score.mjs'

const WISHES = ['rainy night lo-fi', 'warm sunrise', 'focused deep work', 'playful and curious', 'spacious and cosmic', 'elegant minimal piano', 'retro synth', 'organic acoustic textures', 'confident product launch', 'underwater', 'winter evening', 'lofi hip hop beats to study to']
const of = (text) => colorOf(readWish(text).wish)

test('twelve moods people would type: twelve leads, twelve rows, three tempos or more, light and dark keys', () => {
  const all = WISHES.map(of)
  for (const what of ['id', 'lead', 'bass', 'around']) assert.equal(new Set(all.map((one) => one[what])).size, 12, what)
  assert.ok(new Set(all.map(({ bpm }) => bpm)).size >= 3); assert.ok(new Set(all.map(({ key }) => key)).size >= 4)
  assert.ok(all.some(({ drums }) => !drums) && all.some(({ drums }) => drums))
})
test('the eight ready moods are eight rows of the table, and go as they are', () => {
  assert.equal(VIBES.length, 8)
  assert.equal(new Set(VIBES.map(({ wish }) => of(wish).id)).size, 8); assert.equal(new Set(VIBES.map(({ wish }) => of(wish).lead)).size, 8)
  for (const { wish } of VIBES) assert.deepEqual([readWish(wish).wish, readWish(wish).say], [wish, ''])
})
test('every order has every rule, the parts begin on whole seconds, and what leads is said in each part', () => {
  for (const text of [...WISHES, '', 'dark and slow synth', 'no drums, harp', ...COLORS.map(({ strong }) => [...strong].join(' '))]) {
    const order = musicOrder(text), { bpm, sections, seconds } = musicPlan(text)
    for (const rule of [/^Lo-fi electronic background music for a presentation, led by /, /no singing, no rap, no speech, no humming, no choir, no vocal chops, no vocal samples, no voice-like lead\. No lyrics\./, /strictly steady tempo/, /quiet bed that stays in the background/, /no drops, no big hits, no risers, no crashes, no solos, no sudden stops/, /the rules above win\./, /Instrumental only\.$/]) assert.match(order, rule, text)
    assert.ok([60, 70, 80, 96].includes(bpm)); assert.match(order, new RegExp(`Exactly ${bpm} BPM, 4/4`))
    let at = 0
    const starts = [...order.matchAll(/^\[(\d+):(\d\d) - (\d+):(\d\d)\]/gm)].map(([, m, s]) => Number(m) * 60 + Number(s))
    sections.forEach(({ bars }, k) => { assert.ok(Math.abs(at - Math.round(at)) < 1e-9, text); assert.equal(starts[k], Math.round(at)); at += (bars * 240) / bpm })
    assert.equal(Math.round(at), seconds); assert.ok(seconds >= 90 && seconds <= 130)
    const { lead } = colorOf(readWish(text).wish || VIBES[0].wish), name = lead.replace(/^an? /, '')
    assert.ok(order.split(name).length - 1 >= 5, `${text}: ${name}`)
    assert.doesNotMatch(order, /undefined|null|\.\.|\s,/)
  }
})
test('each key has every note the transition sounds are struck on', () => {
  const scales = { 'C major': 0, 'A minor': 0, 'G major': 7, 'E minor': 7, 'F major': 5, 'D minor': 5 }, struck = new Set(FIRST_LIGHT.bells.map((midi) => midi % 12))
  const walk = (value) => { if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') { for (const midi of [value.midi].flat()) if (typeof midi === 'number') struck.add(Math.round(midi) % 12); Object.values(value).forEach(walk) } }
  walk(RECIPES)
  assert.ok(struck.size >= 4); assert.deepEqual([...KEYS].sort(), Object.keys(scales).sort())
  for (const key of KEYS) for (const note of struck) assert.ok([0, 2, 4, 5, 7, 9, 11].includes((note - scales[key] + 12) % 12), `${key}: ${note}`)
  for (const { key } of COLORS) assert.ok(KEYS.includes(key))
})
test('what the wish names itself comes first: an instrument, faster or slower, darker or brighter, no drums', () => {
  assert.match(of('winter evening with piano').lead, /felt piano/); assert.ok(!of('winter evening with piano').never.includes('piano'))
  assert.match(of('retro harp').lead, /harp/); assert.match(of('rainy vibraphone').lead, /vibraphone/)
  assert.equal(of('slow retro synth').bpm, 60); assert.equal(of('upbeat acoustic').bpm, 96)
  assert.equal(of('dark confident').key, 'A minor'); assert.equal(of('bright rainy night').key, 'C major')
  for (const text of ['warm lo-fi, no drums', 'warm, without drums', 'retro without a beat']) { assert.equal(colorOf(text).drums, null, text); assert.match(orderOf(text), /Drums: none/); assert.doesNotMatch(orderOf(text), /drums and the bass come in|The drums are soft/) }
})
test('what is said not to be there is never what plays', () => {
  for (const text of ['elegant, no piano', 'calm without piano', 'not a piano, warm', 'never any piano', 'lofi study beats, no piano']) { assert.doesNotMatch(colorOf(text).lead, /piano/, text); assert.match(orderOf(text), /no piano/, text) }
  const plays = /^Instruments.*?There is/m.exec(orderOf('organic without guitars'))[0]; assert.doesNotMatch(plays, /guitar/)
  assert.notEqual(colorOf('warm, not rainy').id, 'rain'); assert.notEqual(colorOf('playful but not too retro').id, 'retro')
})
test('every word of the table can be sent, and a mood no row knows is plain lo-fi', () => {
  for (const { id, strong, also } of COLORS) for (const word of [...strong, ...also]) assert.equal(wordOf(word).is, 'mood', `${id}: ${word}`)
  assert.equal(colorOf('nice').id, 'study'); assert.equal(colorOf('').id, 'study'); assert.equal(colorOf(null).id, 'study')
  assert.equal(of('sunnier').id, 'sunrise'); assert.equal(planOf('nice').bpm, 80)
})
