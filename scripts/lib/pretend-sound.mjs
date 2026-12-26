// A sound engine that makes no sound, for checks in Node: it keeps what was started, when, and on what. Time is set by hand.
// And a pretend stream of music, as a model that makes music while it plays would be joined (sound/stream.mjs).
class Param { constructor(value = 0) { this.value = value; this.events = [] } }
for (const name of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime']) Param.prototype[name] = function plan(value, at) { this.events.push({ name, value, at }); return this }
Param.prototype.cancelScheduledValues = function forget(at) { this.events = this.events.filter((one) => one.at < at); return this }

/** How loud (or whatever it is) one of its numbers is at a time, once everything was planned: in straight lines, as the sound engine goes. */
export function levelAt({ events }, t) {
  let was = null
  for (const one of events) { if (one.at > t) return !was ? 0 : one.name === 'linearRampToValueAtTime' ? was.value + ((one.value - was.value) * (t - was.at)) / (one.at - was.at) : was.value; was = one }
  return was?.value ?? 0
}
export function pretendEngine(sampleRate = 8000) {
  const started = [], filters = [], gains = []
  const node = (extra = {}) => ({ connect(to) { this.to ??= to; return to }, disconnect() {}, ...extra })
  const source = (extra) => { const one = node({ ...extra, start(at, offset = 0) { started.push(Object.assign(one, { at, offset, until: Infinity })) }, stop(at) { one.until = at } }); return one }
  return {
    currentTime: 0, sampleRate, started, filters, gains, destination: node(),
    createGain: () => { const one = node({ gain: new Param(1) }); gains.push(one); return one }, createStereoPanner: () => node({ pan: new Param() }), createConvolver: () => node(), createChannelSplitter: () => node(), createChannelMerger: () => node(),
    createBiquadFilter: () => { const one = node({ frequency: new Param(350), Q: new Param(1), gain: new Param() }); filters.push(one); return one },
    createOscillator: () => source({ frequency: new Param(440), detune: new Param() }), createBufferSource: () => source({ buffer: null, loop: false, playbackRate: new Param(1) }),
    createBuffer: (channels, length, rate) => { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { length, numberOfChannels: channels, sampleRate: rate, duration: length / rate, getChannelData: (k) => data[k], copyToChannel: (from, k) => data[k].set(from) } },
  }
}

/** `beats`: whether it says where its beats are. `play(seconds)` hands over so much sound. */
export function pretendStream({ bpm = 100, rate = 8000, late = 2, beats = true, first = 0.25 } = {}) {
  const asked = []
  let give = null
  return {
    bpm, rate, late, asked, closed: false,
    async open({ onSound, onBeat }) { give = onSound; if (beats) onBeat(first) },
    steer(how) { asked.push(how) },
    play(seconds) { const size = Math.round(rate * 0.5); for (let k = 0; k < seconds * 2; k += 1) give(new Float32Array(size), new Float32Array(size)) },
    close() { this.closed = true },
  }
}
