// What the bank of transition sounds is like to an ear, measured on the sound itself: worked out ahead in Chromium, then
// loudness, peaks, timing against the move, and how far any two sets are apart. SOUND_BANK_FACTS=<file>: the numbers.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { SOUND_SETS } from '../web/app/imports/api/common/sound-bank.mjs'
import { LANDS } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { TRAVEL } from '../web/app/imports/ui/components/presentations/sound/effects.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { MOMENTS, thirty } from './lib/sound-bank-moments.mjs'
import { apart, begins, likeness, loudest, middle, missing, openBank, peak, steps } from './lib/sound-bank-render.mjs'

const skip = browserSkip(missing), REAL = SOUND_SETS.filter(({ id }) => id !== 'none').map(({ id }) => id), SIX = Object.keys(MOMENTS).slice(0, 6), facts = {}, sounds = {}
let bank = null
before(async () => {
  if (skip) return
  bank = await openBank()
  for (const set of REAL) { sounds[set] = {}; facts[set] = {}; for (const [name, how] of Object.entries(MOMENTS)) { const sound = (sounds[set][name] = await bank.one({ choice: { set }, ...how })); facts[set][name] = { loud: loudest(sound), phone: loudest(sound, { phone: true }), peak: peak(sound), begins: begins(sound) - 0.2, middle: middle(sound) - 0.2, ...likeness(sound) } } }
}, { timeout: 180000 })
after(async () => { assert.deepEqual(bank?.errors ?? [], []); await bank?.close(); if (process.env.SOUND_BANK_FACTS) writeFileSync(process.env.SOUND_BANK_FACTS, JSON.stringify(facts, null, 1)) })
const all = (of) => { for (const set of REAL) for (const [name, said] of Object.entries(facts[set])) if (MOMENTS[name]) of(set, name, said, facts.slatebox[name]) }

test('no set is louder than the first one, and none is lost', { skip }, () => {
  all((set, name, said, first) => {
    assert.ok(said.loud <= first.loud + 0.5, `${set} ${name}: ${said.loud} LUFS, the first ${first.loud}`)
    assert.ok(said.peak <= first.peak + 1.5, `${set} ${name}: peak ${said.peak} dB, the first ${first.peak}`)
    // the very short ones are held by their peak, not their loudness
    if (SIX.includes(name)) assert.ok(said.loud >= first.loud - 12 && said.phone >= -44, `${set} ${name}: ${said.loud} LUFS, over 500 Hz ${said.phone}`)
  })
})

test('the landing is heard within 5 ms of the moment the camera is there, and is over soon', { skip }, () => {
  for (const set of REAL) for (const kind of ['lift', 'move', 'settle']) {
    const { begins: at, lasts } = facts[set][`land ${kind}`], wants = (LANDS[kind] * MOMENTS[`land ${kind}`].ms) / 1000
    assert.ok(at - wants > -0.0005 && at - wants < 0.005, `${set} ${kind}: ${((at - wants) * 1000).toFixed(1)} ms off`)
    assert.ok(lasts < 1.2, `${set} ${kind} lasts ${lasts}`)
  }
})

test('the way there is loudest where the camera is fastest, at three lengths', { skip, timeout: 120000 }, async () => {
  for (const set of REAL) for (const [kind, lengths] of [['lift', [1150, 1450, 1750]], ['move', [1100, 1400, 1750]], ['settle', [1000, 1250, 1550]]]) for (const ms of lengths) {
    const sound = await bank.one({ choice: { set }, part: 'way', kind, ms }), [from, to] = TRAVEL[kind], start = kind === 'lift' ? from / 2 : from, fastest = ((start + to) / 2) * (ms / 1000)
    // the room it stands in rings after it, so its middle may be later, not sooner
    const off = middle(sound) - 0.2 - fastest
    assert.ok(off > -0.09 && off < 0.2, `${set} ${kind} ${ms}: ${Math.round(off * 1000)} ms from the fastest`)
  }
})

test('it goes to the side the camera goes, and nobody loses it on one ear', { skip, timeout: 60000 }, async () => {
  for (const set of REAL) {
    const lean = async (side) => { const sound = await bank.one({ choice: { set }, part: 'way', kind: 'move', side }), [l, r] = ['left', 'right'].map((ear) => steps(sound, ear)), half = 73, sum = (a, b, e) => a.slice(b, e).reduce((x, y) => x + y, 1e-12), dB = (b, e) => 10 * Math.log10(sum(r, b, e) / sum(l, b, e)); return { turn: dB(half, 110) - dB(25, half), whole: dB(0, 200) } }
    const right = await lean(0.9), left = await lean(-0.9)
    assert.ok(right.turn - left.turn > 1.5, `${set}: ${right.turn} and ${left.turn}`)
    assert.ok(Math.abs(right.whole) < 9 && Math.abs(left.whole) < 9, `${set}: ${right.whole} ${left.whole}`)
  }
})

test('no two sets measure alike: any two are much further apart than one set is from itself on another day', { skip, timeout: 120000 }, async (t) => {
  const own = {}
  for (const set of REAL) own[set] = Math.max(...await Promise.all(SIX.map(async (name) => apart(facts[set][name], likeness(await bank.one({ choice: { set }, ...MOMENTS[name], seed: 99 }))))))
  const pairs = REAL.flatMap((a, k) => REAL.slice(k + 1).map((b) => { const far = SIX.map((name) => apart(facts[a][name], facts[b][name])); return { a, b, least: Math.min(...far), mean: far.reduce((x, y) => x + y, 0) / 6 } })).sort((x, y) => x.mean - y.mean)
  facts.itself = own; facts.pairs = pairs
  t.diagnostic(`itself ${JSON.stringify(own)}`); t.diagnostic(`closest ${JSON.stringify(pairs.slice(0, 5))}`)
  for (const { a, b, least, mean } of pairs) assert.ok(mean > 0.45 && least > 0.2 && mean > 1.5 * Math.max(own[a], own[b]), `${a} and ${b}: ${mean.toFixed(2)}, at the closest ${least.toFixed(2)}`)
})

test('thirty moves in a row: no clipping, none louder than the rest, and quiet once it is over', { skip, timeout: 120000 }, async (t) => {
  for (const set of REAL) {
    const { moves, seconds } = thirty(), talk = await bank.talk({ choice: { set }, moves, seconds }), part = (from, to) => ({ left: talk.left.subarray(from * 48000, to * 48000), right: talk.right.subarray(from * 48000, to * 48000) })
    const each = moves.map(({ at, kind }) => [kind, loudest(part(at / 1000, at / 1000 + 2.3))]), of = (kind) => each.filter(([is]) => is === kind).map(([, v]) => v)
    facts[set].thirty = { peak: peak(talk), each: each.map(([, v]) => +v.toFixed(1)) }
    assert.ok(peak(talk) < -6, `${set}: ${peak(talk)} dB`)
    for (const kind of ['lift', 'move', 'settle']) assert.ok(Math.max(...of(kind)) - Math.min(...of(kind)) < 12, `${set} ${kind}: ${of(kind)}`)
    assert.ok(peak(part(73, 74)) < -60, `${set} is over: ${peak(part(73, 74))}`)
  }
  t.diagnostic(JSON.stringify(Object.fromEntries(REAL.map((set) => [set, +facts[set].thirty.peak.toFixed(1)]))))
})

test('the loudest anybody can ask for, pressed ten times in 2.5 s, does not clip', { skip, timeout: 60000 }, async () => {
  for (const set of REAL) {
    const moves = Array.from({ length: 10 }, (_, k) => ({ at: 100 + 250 * k, kind: ['lift', 'move', 'settle'][k % 3], ms: 1150, size: 1, side: k % 2 ? 1 : -1 }))
    const far = peak(await bank.talk({ choice: { set, soft: -1, dark: -1, short: -1 }, moves, seconds: 5 })), one = peak(await bank.talk({ choice: { set, soft: -1, dark: -1, short: -1 }, moves: [{ at: 100, kind: 'lift', ms: 1150, size: 1 }], seconds: 3 }))
    assert.ok(far < -3 && one < -3, `${set}: ${far} and ${one}`)
  }
})

test('softer, darker and shorter are that, for every set', { skip, timeout: 120000 }, async (t) => {
  const said = [], wrong = [], ok = (is, what) => { if (!is) wrong.push(what) }
  for (const set of REAL) for (const name of ['way lift', 'land lift', 'land move']) {
    const how = async (more) => { const sound = await bank.one({ choice: { set, ...more }, ...MOMENTS[name] }); return { loud: loudest(sound), ...likeness(sound) } }, as = facts[set][name]
    const soft = await how({ soft: 1 }), dark = await how({ dark: 1 }), bright = await how({ dark: -1 }), short = await how({ short: 1 })
    ok(Math.abs(as.loud - soft.loud - 4) < 0.3, `${set} ${name} softer: ${as.loud} to ${soft.loud}`)
    ok(as.loud - dark.loud < 6, `${set} ${name} darker is lost: ${as.loud} to ${dark.loud}`)
    const [down, up] = [dark.bright / as.bright, bright.bright / as.bright]
    said.push(`${set} ${name} ${as.bright} Hz x${down.toFixed(2)} x${up.toFixed(2)}`)
    ok(down < 0.92 && up > 1.03, `${set} ${name}: ${as.bright} Hz bright, darker ${dark.bright}, brighter ${bright.bright}`)
    ok(Math.abs(bright.loud - as.loud) < 4.1, `${set} ${name} brighter is another loudness: ${as.loud} to ${bright.loud}`)
    ok(short.lasts <= as.lasts + 0.011, `${set} ${name} shorter: ${as.lasts} to ${short.lasts}`)
  }
  t.diagnostic(`darker/brighter: ${said.join(', ')}`)
  assert.deepEqual(wrong, [])
})

test('cheap enough to plan while a presentation runs', { skip }, async (t) => {
  for (const set of REAL) { const { ready, plan } = (facts[set].cost = await bank.cost({ choice: { set } })); assert.ok(ready < 120 && plan < 6, `${set}: ${ready} ms to make ready, ${plan} ms a move`) }
  t.diagnostic(JSON.stringify(Object.fromEntries(REAL.map((set) => [set, facts[set].cost]))))
})
