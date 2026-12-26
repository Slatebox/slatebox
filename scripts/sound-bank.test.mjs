// The bank of transition sounds (api/common/sound-bank.mjs, presentations/sound/bank.mjs) without a browser: its words, its
// tables, and what each set asks of a pretend sound engine. How the sets sound is measured in sound-bank-sound.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanSoundSet, SOUND_CHANGES, SOUND_SETS, soundSetAsk, soundSetName } from '../web/app/imports/api/common/sound-bank.mjs'
import { along, bankEffects, RECIPES, tryOut } from '../web/app/imports/ui/components/presentations/sound/bank.mjs'
import { ownEffects, speedOf } from '../web/app/imports/ui/components/presentations/sound/effects.mjs'
import { AFTER, createPlayer } from '../web/app/imports/ui/components/presentations/sound/player.mjs'
import { LANDS } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { pretendEngine } from './lib/pretend-sound.mjs'

const REAL = SOUND_SETS.filter(({ id }) => id !== 'none').map(({ id }) => id), MS = { lift: 1450, move: 1400, settle: 1250 }
const plain = (set, more = {}) => ({ set, soft: 0, dark: 0, short: 0, ...more })
/** What a set starts, on what, for one move by itself. */
function heard(effects, move) {
  const ctx = pretendEngine(), out = ctx.createGain(), hit = ctx.createGain()
  effects.load(ctx)
  const way = [], land = [], ends = (node) => { let at = node; while (at && at !== out && at !== hit) at = at.to; return at }
  effects.play({ out, hit, at: 1, move: { seconds: MS[move.kind] / 1000, land: LANDS[move.kind] * (MS[move.kind] / 1000), size: 0.6, ...move } })
  for (const one of ctx.started) (ends(one) === out ? way : land).push(one)
  return { ctx, way, land }
}

test('the table: ten rows, today\'s sounds first, none last; short plain words', () => {
  assert.deepEqual(SOUND_SETS.map(({ id }) => id), ['slatebox', 'air', 'paper', 'wood', 'glass', 'tape', 'water', 'piano', 'synth', 'none'])
  assert.deepEqual(REAL.slice(1), Object.keys(RECIPES))
  assert.equal(new Set(SOUND_SETS.map(({ name }) => name)).size, SOUND_SETS.length)
  for (const { name, about, say } of SOUND_SETS) { assert.ok(name.length <= 12 && about.length <= 36, `${name}: ${about}`); assert.ok(say.length > 3); assert.doesNotMatch(name + about, /\bAI\b|colour/) }
})

test('words: the names, how people say them, and small changes', () => {
  const is = (text, want, was = 'slatebox') => assert.deepEqual(soundSetAsk(text, typeof was === 'string' ? plain(was) : was), { ...want, found: true }, text)
  for (const { id, name, say } of SOUND_SETS) for (const text of [name, name.toUpperCase(), `make it ${say[0]}`, `like ${say.at(-1)}, please`]) is(text, plain(id), 'glass')
  is('wooden', plain('wood')); is('like paper', plain('paper')); is('softer', plain('water', { soft: 1 }), 'water')
  is('a bit softer and darker', plain('water', { soft: 1, dark: 1 }), 'water'); is('much softer', plain('slatebox', { soft: 2 }))
  is('Make it like wood, but shorter', plain('wood', { short: 1 })); is('a soft air sound', plain('air')); is('the low synth, softer', plain('synth', { soft: 1 }))
  is('too loud', plain('tape', { soft: 1 }), 'tape'); is('not so dark', plain('tape', { dark: -1 }), 'tape'); is('less bright', plain('tape', { dark: 1 }), 'tape'); is("it's way too quiet", plain('tape', { soft: -1 }), 'tape')
  is('warmer but not softer', plain('glass', { dark: 1 }), 'glass')
  is('glass instead of wood', plain('glass'), 'wood'); is('instead of wood, tape', plain('tape'), 'wood'); is('from paper to water', plain('water'), 'paper'); is('swap the glass for paper', plain('paper'), 'glass'); is('not wood, piano', plain('piano'), 'wood')
  is('anything but glass', plain('tape'), 'glass'); is('not water', plain('piano'), 'piano'); is('something else', plain('air')); is('another one', plain('slatebox'), 'synth')
  for (const text of ['no sounds', 'no transition sounds', 'none', 'turn them off', 'turn the sounds off', 'switch it off', 'without any effects', 'silent']) is(text, plain('none'))
  is('back to normal', plain('wood'), plain('wood', { soft: 2, dark: 1 })); is('the original', plain('slatebox'), plain('wood', { soft: 2, dark: 1 }))
  // a set takes its place, the small changes stay, and they add up no further than their range
  is('paper', plain('paper', { soft: 1 }), plain('wood', { soft: 1 })); is('softer', plain('wood', { soft: 2 }), plain('wood', { soft: 2 })); is('brighter', plain('wood', { dark: 0 }), plain('wood', { dark: 1 }))
})

test('words that mean nothing here leave everything as it was; nothing makes it fail', () => {
  const was = plain('wood', { soft: 1 })
  for (const text of ['', '   ', 'hello', '🎹🎹', 'no big drops', 'not darker', 'why?', '(((', '\\b[', null, undefined, 7, {}, [], NaN, Symbol('x'), () => {}, { toString() { throw new Error('no') } }]) assert.deepEqual(soundSetAsk(text, was), { ...was, found: false }, typeof text === 'string' ? text : typeof text)
  const from = performance.now()
  for (const text of ['not '.repeat(5000), 'from paper '.repeat(2000), 'a'.repeat(1e6), 'too much '.repeat(3000)]) assert.ok(REAL.includes(soundSetAsk(text, was).set))
  assert.ok(performance.now() - from < 500)
  // any words, in any order, give a choice that can be played
  const words = [...SOUND_SETS.flatMap(({ say }) => say), 'not', 'too', 'less', 'instead of', 'from', 'to', 'softer', 'darker', 'shorter', 'loud', 'off', 'no', 'sounds', 'much', '?', '-']
  let seed = 5, now = null
  const some = () => { seed = (seed * 48271) % 2147483647; return words[seed % words.length] }
  for (let k = 0; k < 4000; k += 1) { const { found, ...next } = soundSetAsk(Array.from({ length: 1 + (k % 7) }, some).join(' '), now); assert.equal(typeof found, 'boolean'); assert.deepEqual(cleanSoundSet(next), next); now = next }
})

test('whatever was stored can be played, and has a name', () => {
  for (const value of [null, undefined, 'drums', 3, [], { set: 'x', soft: 'a', dark: NaN, short: Infinity }, { set: '__proto__' }]) { const is = cleanSoundSet(value); assert.equal(is.set, 'slatebox'); assert.ok(bankEffects(value)) }
  assert.deepEqual(cleanSoundSet({ set: 'wood', soft: 99, dark: -99, short: 1.2, more: 1 }), { set: 'wood', soft: 2, dark: -1, short: 1 })
  assert.deepEqual(cleanSoundSet('paper'), plain('paper'))
  assert.deepEqual([soundSetName('wood'), soundSetName({ set: 'wood', soft: 1 }), soundSetName({ set: 'air', soft: 2, dark: -1 }), soundSetName({ set: 'air', soft: 1, dark: 1, short: 1 }), soundSetName({ set: 'none', soft: 1 })], ['Wood', 'Wood, softer', 'Soft air, much softer and brighter', 'Soft air, softer, darker and shorter', 'None'])
})

test('the first set is the one the owner liked, to the last number', () => {
  const told = (effects) => { const { ctx } = heard(effects, { kind: 'lift', hops: 3, side: 0.4 }); effects.play({ out: ctx.destination, hit: ctx.destination, at: 4, move: { kind: 'move', seconds: 1.4, land: 0.86, side: -0.6 } }); effects.breath({ out: ctx.destination, at: 6, seconds: 1 }); return JSON.stringify([ctx.started.map(({ at, until, offset, type, frequency }) => [at, until, offset, type, frequency?.events]), ctx.filters.map(({ type, frequency, Q }) => [type, frequency, Q]), ctx.gains.map(({ gain }) => gain)], (_, v) => (v instanceof Float32Array ? [...v] : v)) }
  assert.equal(told(bankEffects(null)), told(ownEffects()))
})

test('each set: something on the way and something struck, the landing on its moment, nothing struck before it', () => {
  for (const set of REAL) for (const kind of ['lift', 'move', 'settle']) {
    const { way, land } = heard(bankEffects({ set }), { kind }), lands = 1 + LANDS[kind] * (MS[kind] / 1000)
    assert.ok(way.length && land.length, `${set} ${kind}`)
    assert.ok(Math.abs(Math.min(...land.map(({ at }) => at)) - lands) < 1e-9, `${set} ${kind} begins ${Math.min(...land.map(({ at }) => at)) - lands} s off`)
    assert.ok(land.every(({ at }) => at < lands + 0.1), `${set} ${kind}: one landing, not two`)
    assert.ok(way.every(({ at, until }) => at >= 1 && until < 1 + MS[kind] / 1000 + 0.2))
    assert.ok(way.length + land.length <= 26, `${set} ${kind}: ${way.length + land.length} sounds for one move`)
  }
})

test('each set knows what the first one knows: a tiny way across has no sound, a hurried move no landing, light has its bells, quiet is quiet', () => {
  for (const set of REAL) {
    const effects = () => bankEffects({ set }), all = ({ way, land }) => [way.length, land.length]
    assert.deepEqual(all(heard(effects(), { kind: 'move', size: 0.05 })), [0, 0], set)
    assert.equal(heard(effects(), { kind: 'lift', hits: false }).land.length, 0, set)
    assert.ok(heard(effects(), { kind: 'move', size: 0.05, hops: 2 }).land.length >= 2, set)
    const most = (quiet) => Math.max(...heard(effects(), { kind: 'lift', quiet }).ctx.gains.flatMap(({ gain }) => gain.events.map(({ value }) => (typeof value === 'number' ? value : Math.max(...value)))))
    // the first set takes less off its landings than off its air: as it was when it was chosen
    const less = 20 * Math.log10(most(-6) / most(0))
    assert.ok(set === 'slatebox' ? less < -3 : Math.abs(less + 6) < 0.01, `${set}: ${less}`)
  }
})

test('the camera is what is heard: ticks come thick where it is fast, a move that was cut short sets out loud, the same talk sounds the same twice', () => {
  const at = along(speedOf(0), 12), gaps = at.slice(1).map((t, k) => t - at[k]), middle = gaps.slice(3, 7)
  assert.ok(Math.max(...middle) < gaps[0] && at.every((t, k) => t > 0 && t < 1 && (!k || t > at[k - 1])), JSON.stringify(at))
  for (const set of REAL) {
    const start = (bent) => heard(bankEffects({ set }), { kind: 'move', bent }).ctx.gains.flatMap(({ gain }) => gain.events.filter(({ name }) => name === 'setValueCurveAtTime').map(({ value }) => value[0]))
    if (set !== 'wood') { assert.ok(Math.max(...start(0)) < 1e-9, set); assert.ok(Math.max(...start(0.9)) > 1e-3, set) }
    const twice = () => JSON.stringify(heard(bankEffects({ set }), { kind: 'move' }).ctx.started.map(({ at: t, frequency }) => [t, frequency?.events]))
    assert.equal(twice(), twice(), set)
  }
})

test('small changes: softer and darker are done to all of a set, shorter to each of its sounds; the landing stays where it is', () => {
  for (const set of REAL) {
    const last = (choice) => { const { land } = heard(bankEffects({ set, ...choice }), { kind: 'lift' }); return [Math.min(...land.map(({ at }) => at)), Math.max(...land.map(({ until }) => until))] }
    const [at, until] = last({}), [soon, over] = last({ short: 1 }), [same, long] = last({ short: -1 })
    assert.equal(at, soon); assert.equal(at, same); assert.ok(over < until && until < long, set)
    const { ctx } = heard(bankEffects({ set, dark: 2, soft: 2 }), { kind: 'lift' })
    assert.ok(ctx.filters.some(({ type, frequency }) => type === 'lowpass' && frequency.value > 150 && frequency.value < 2000), set)
    assert.ok(ctx.gains.some(({ gain }) => Math.abs(gain.value - 10 ** (-8 / 20)) < 1e-9), set)
  }
  assert.deepEqual(Object.values(SOUND_CHANGES), [[-1, 2], [-1, 2], [-1, 2]])
})

test('with the real player: every set lands with the camera, and "none" is a talk without effects', () => {
  assert.equal(bankEffects({ set: 'none' }), null)
  for (const set of [...REAL, 'none']) {
    const ctx = pretendEngine(), effects = bankEffects({ set }), clock = { of: (ms) => ms / 1000, page: (t) => t * 1000, soon: () => ctx.currentTime, ms: () => ctx.currentTime * 1000 }, player = createPlayer({ ctx, clock })
    effects?.load(ctx); player.use({ music: null, effects })
    ctx.currentTime = 2; player.onMove({ kind: 'lift', ms: 1450, at: 2000, size: 0.6 })
    const lands = 2 + LANDS.lift * 1.45 + AFTER
    if (set === 'none') assert.equal(ctx.started.length, 0)
    else assert.ok(ctx.started.some(({ at }) => Math.abs(at - lands) < 1e-9), set)
  }
})

test('the play button: a rise and a way across, over in under five seconds, and stop is safe twice', async () => {
  for (const set of REAL) {
    const ctx = pretendEngine(), effects = bankEffects({ set })
    effects.load(ctx)
    const one = tryOut({ ctx, effects })
    assert.ok(ctx.started.length && one.seconds < 5, set)
    assert.ok(ctx.started.every(({ at }) => at > 0 && at < one.seconds - 1), set)
    one.stop(); one.stop()
  }
})

test('all of it is our own: numbers and code, no file, no address, no key', () => {
  for (const file of ['ui/components/presentations/sound/bank.mjs', 'api/common/sound-bank.mjs', 'ui/components/presentations/SoundBank.jsx']) assert.doesNotMatch(readFileSync(new URL(`../web/app/imports/${file}`, import.meta.url), 'utf8'), /https?:|fetch\(|new Audio|API_KEY|\.(?:mp3|wav|ogg|m4a)\b|base64/)
})
