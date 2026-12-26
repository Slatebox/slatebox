// Where a talk seems to be: water, rain, or wind, very softly under the music, and only while the picture shows it (its air,
// or water that moves in the drawing). Computed from filtered noise by our own code, so it belongs to everybody and no file
// is fetched. The player (player.mjs) says when; here is how it sounds.
//
//   placeOf({ air, motions }, piece) → 'water' | 'rain' | 'wind' | null
//   createPlaces({ pause }) → { load(ctx, names), connect(node), go(name, now), stop(now), name }
import { Level } from './kit.mjs'
import { dice, gainOf } from './voices.mjs'

export const PLACES = Object.freeze(['water', 'rain', 'wind'])
/** Seconds one goes round in. No two of its sounds repeat inside it, and it is long enough that nobody hears it come again. */
export const ROUND = 14
/** Two seconds in and out: nobody hears it begin. */
const COMES = 2, GOES = 1.6
/** How loud each is drawn, in dB: 14 under music at -20 LUFS, as measured (scripts/sound-places.test.mjs holds it there). */
const LEVELS = { water: -14, rain: -19.6, wind: -9.4 }
/** Music that has a place of its own already. */
const HAS_ITS_OWN = ['rain', 'water']

/** What is heard of what is seen: water in the drawing before the air around it. What this release does not know is silent. */
export function placeOf({ air = null, motions = [] } = {}, piece = null) {
  if (HAS_ITS_OWN.includes(piece)) return null
  const names = (Array.isArray(motions) ? motions : []).map((one) => one?.name ?? one)
  if (['fall', 'flow', 'waves'].some((one) => names.includes(one))) return 'water'
  return { rain: 'rain', bubbles: 'water', snow: 'wind', leaves: 'wind', clouds: 'wind' }[air?.name ?? air] ?? null
}

/** Slow and never the same: a few waves whose lengths fit the round, so it meets itself where it ends. 0 to 1. */
const wander = (random, seconds, turns) => { const waves = turns.map((n) => [Math.round(n), random() * 2 * Math.PI]); return (t) => 0.5 + (0.5 * waves.reduce((sum, [n, from]) => sum + Math.sin((2 * Math.PI * n * t) / seconds + from), 0)) / waves.length }

/** One place as two sides of sound that go round. Each `yield` is a moment for the page. */
export function* drawPlace(name, rate, { seconds = ROUND, seed = 911 } = {}) {
  const size = Math.round(rate * seconds), lap = Math.round(rate * 1.2), sides = [new Float32Array(size), new Float32Array(size)]
  for (const [side, out] of sides.entries()) {
    const random = dice(seed + 101 * side + { water: 1, rain: 2, wind: 3 }[name]), slow = wander(dice(seed + 7), seconds, { water: [3, 5, 8], rain: [1, 2, 3], wind: [2, 3, 5] }[name]), quick = wander(random, seconds, [9, 14, 23])
    // noise through a filter whose place moves; drawn a little longer, so that its end runs into its beginning
    const long = new Float32Array(size + lap)
    let low = 0, band = 0, top = 0
    for (let from = 0; from < long.length; from += 4096) {
      const t = from / rate, a = slow(t), b = quick(t)
      const [hz, damp, loud] = name === 'water' ? [260 + 260 * a + 120 * b, 0.9, 0.5 + 0.5 * a] : name === 'rain' ? [1500 + 500 * a, 1.6, 0.8 + 0.2 * a] : [190 + 330 * a * a + 60 * b, 0.75, 0.25 + 0.75 * a * a]
      const f = 2 * Math.sin((Math.PI * hz) / rate)
      for (let i = from; i < Math.min(from + 4096, long.length); i += 1) {
        const white = random() * 2 - 1
        band += f * (white - low - damp * band); low += f * band
        // rain is soft at its top, never a hiss
        top += ((name === 'rain' ? band : low) - top) * (name === 'rain' ? 0.35 : 0.5)
        long[i] = top * loud
      }
      if (from % 65536 === 0) yield
    }
    for (let i = 0; i < size; i += 1) { const u = i / lap; out[i] = i < lap ? long[i] * Math.sin((u * Math.PI) / 2) + long[size + i] * Math.cos((u * Math.PI) / 2) : long[i] }
    yield
    // drops: many small ones for rain, few and round ones for water
    const drops = name === 'rain' ? 34 * seconds : name === 'water' ? 3.2 * seconds : 0
    for (let n = 0; n < drops; n += 1) {
      const at = Math.floor(random() * size), rain = name === 'rain', hz = rain ? 1400 + 2600 * random() : 380 + 620 * random(), fall = rate * (rain ? 0.004 + 0.006 * random() : 0.035 + 0.05 * random()), loud = (rain ? 0.05 : 0.055) * random() ** 2, up = rain ? 0 : 0.5 + random()
      let turn = 0
      for (let k = 0, most = Math.round(fall * 6); k < most; k += 1) { turn += (2 * Math.PI * hz * (1 + (up * k) / most)) / rate; out[(at + k) % size] += Math.sin(turn) * loud * Math.min(1, k / (rate * 0.002)) * Math.exp(-k / fall) }
      if (n % 60 === 59) yield
    }
  }
  const much = gainOf(LEVELS[name])
  for (const out of sides) for (let i = 0; i < size; i += 1) out[i] *= much
  return { left: sides[0], right: sides[1] }
}
export function drawPlaceNow(name, rate, how) { const work = drawPlace(name, rate, how); for (;;) { const { done, value } = work.next(); if (done) return value } }

/** `pause`: how the page gets its turn while one is drawn (music.mjs). Each is drawn when it is first wanted. */
export function createPlaces({ pause = null } = {}) {
  const drawn = {}
  let ctx = null, out = null, on = null, wanted = null
  async function draw(name) {
    if (drawn[name]) return
    const work = drawPlace(name, ctx.sampleRate)
    let step = work.next()
    while (!step.done) { if (pause) await pause(); step = work.next() }
    const { left, right } = step.value, buffer = ctx.createBuffer(2, left.length, ctx.sampleRate)
    buffer.copyToChannel(left, 0); buffer.copyToChannel(right, 1)
    drawn[name] = buffer
  }
  function leave(now) {
    if (!on) return
    on.level.hold(now).go(0, now, now + GOES)
    try { on.source.stop(now + GOES + 0.05) } catch { /* it never began */ }
    on = null
  }
  function begin(name, now) {
    const source = ctx.createBufferSource(), gain = ctx.createGain()
    source.buffer = drawn[name]; source.loop = true
    source.connect(gain).connect(out)
    on = { name, source, level: new Level(gain.gain, 0) }
    source.start(now); on.level.go(1, now, now + COMES)
  }
  return {
    get name() { return wanted },
    async load(context, names = []) { ctx = context; for (const name of names) await draw(name) },
    connect(node) { out = node },
    /** From now on this one, or none. One that is not drawn yet comes when it is, if it is still wanted then. */
    go(name, now) {
      const next = PLACES.includes(name) ? name : null
      if (next === wanted) return
      wanted = next
      leave(now)
      if (!next || !ctx || !out) return
      if (drawn[next]) begin(next, now); else draw(next).then(() => { if (wanted === next && !on) begin(next, Math.max(now, ctx.currentTime + 0.02)) }).catch(() => { /* a talk without it */ })
    },
    stop(now) { wanted = null; leave(now) },
  }
}
