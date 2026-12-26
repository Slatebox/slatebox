// Music that is made while it plays and comes in as pieces of sound (a model that streams, a band in another room), as
// the player's third kind of music (music.mjs has what it asks of one). It is steered, never told: what is asked for is
// heard some time later. So it can't begin a bar where a move lands. When whoever makes it says where its beats are, moves
// come to them; when nobody does, moves keep their length and only the effects mark the landing.
//
//   stream: { bpm, rate, late      seconds from asking for something until it is heard
//             open({ onSound(left, right), onBeat(first) }) → a promise    `first`: second of the stream a beat falls on
//             steer({ energy, bright, words })      0 to 1, 0 to 1, a few words
//             close() }
import { Level } from './kit.mjs'

/** Seconds kept ready: less, and a slow moment of the network is heard. */
const AHEAD = 0.6
const ASKS = { calm: { energy: 0.2, bright: 0.3 }, walk: { energy: 0.6, bright: 0.7 }, end: { energy: 0.05, bright: 0.2 } }

export function streamMusic(stream, { name = 'stream' } = {}) {
  const beat = 60 / stream.bpm
  let ctx = null, gain = null, level = null, playhead = 0, begun = 0, first = null, walks = false, closed = false
  const waiting = []
  function sound(left, right) {
    if (closed) return
    if (!gain) { waiting.push([left, right]); return }
    const buffer = ctx.createBuffer(2, left.length, stream.rate), source = ctx.createBufferSource()
    buffer.copyToChannel(left, 0); buffer.copyToChannel(right, 1)
    source.buffer = buffer; source.connect(gain)
    // it ran dry: it goes on a little later, and so do its beats
    if (playhead < ctx.currentTime + 0.01) { const at = ctx.currentTime + AHEAD; begun += at - playhead; playhead = at }
    source.start(playhead)
    playhead += left.length / stream.rate
  }
  return {
    name, bpm: stream.bpm, begins: false,
    get bar() { return 4 * beat },
    connect(node) { gain = ctx.createGain(); level = new Level(gain.gain, 0); gain.connect(node); waiting.splice(0).forEach((piece) => sound(...piece)) },
    async load(context) { ctx = context; await stream.open({ onSound: sound, onBeat: (at) => { first = at } }) },
    play(part, at, { now, step = 1 }) {
      walks = part === 'walk'
      const ask = ASKS[part]
      // asked for early, as it is heard late
      stream.steer({ energy: Math.min(1, ask.energy + (walks ? 0.1 * (step - 1) : 0)), bright: ask.bright, at: at - stream.late })
      level.hold(now).go(part === 'end' ? 0 : 1, now, Math.max(at, now + 0.3))
    },
    grid: () => (walks && first !== null ? { first: begun + first, beat } : null),
    back() { /* what was asked for is on its way */ },
    stop(at, seconds = 0.3) { closed = true; level?.hold(at).go(0, at, at + seconds); stream.close() },
  }
}
