// What a film is heard as: Slatebox's own music and small sounds (timed/sound.mjs), worked out on a clock that stands still, brought to
// the loudness films are shown at, and made into AAC by the browser. Only what our own code computes goes into a file that leaves
// Slatebox: a piece that was made with a model may be played here, and never be part of somebody's file (docs/presentation-video.md).
import { mastering } from '../../../../api/common/sound-level.mjs'
import { makeSounds, schedule } from '../timed/sound.mjs'

export const RATE = 48000
const FRAME = 1024 // samples in one packet of AAC
export const BITS = 192000
const AAC = Object.freeze({ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: BITS })
/** The last moments, in seconds, in which it goes out. */
const FADE = 1.1

/** The page has its turn: not a timer, which a page nobody looks at gets once a second. */
export const turn = () => new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); done() }; port2.postMessage(0) })

/** plan: planOf's or planOwn's → an AudioBuffer as long as the film, or null when nothing is heard in it */
export async function soundOf({ seconds, music, hits = [] }, { stopped = () => false } = {}) {
  if (!music && !hits.length) return null
  const buffers = await makeSounds({ music, hits }, { closed: stopped }).done
  if (!buffers || stopped()) return null
  const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE), out = ctx.createGain()
  out.connect(ctx.destination)
  out.gain.setValueAtTime(1, Math.max(0, seconds - FADE)); out.gain.linearRampToValueAtTime(0, seconds)
  // (the music's own time began `phase` before the film did: its first chord is where the camera first rises)
  if (music) schedule(ctx, out, { music: { ...music, parts: music.parts.map(([name, from, to, db]) => [name, from ? from + music.phase : 0, to + music.phase, db]) } }, buffers, music.phase, 0)
  schedule(ctx, out, { hits }, buffers, 0, 0)
  const drawn = await ctx.startRendering(), work = mastering({ left: drawn.getChannelData(0), right: drawn.getChannelData(1), rate: RATE })
  for (let step = work.next(); ; step = work.next()) {
    if (step.done) { drawn.copyToChannel(step.value.left, 0); drawn.copyToChannel(step.value.right, 1); return drawn }
    await turn()
    if (stopped()) return null
  }
}

async function encoded(length, read) {
  const samples = []
  let config = null, failed = null
  const encoder = new window.AudioEncoder({
    output: (chunk, meta) => { if (meta?.decoderConfig?.description) config = new Uint8Array(meta.decoderConfig.description.slice?.(0) ?? meta.decoderConfig.description); const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, pts: samples.length * FRAME, long: FRAME }) },
    error: (error) => { failed = error },
  })
  try {
    encoder.configure(AAC)
    const block = RATE / 10
    for (let from = 0; from < length; from += block) {
      const n = Math.min(block, length - from), data = new Float32Array(n * 2)
      read(from, n, data)
      const piece = new window.AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((from * 1e6) / RATE), data })
      encoder.encode(piece); piece.close()
      if (encoder.encodeQueueSize > 40) await turn()
      if (failed) throw failed
    }
    await encoder.flush()
    if (failed) throw failed
  } finally { if (encoder.state !== 'closed') encoder.close() }
  if (!config || !samples.length) throw new Error('aac')
  return { config, samples }
}

/** What an encoder of this kind puts before the first sample, when it can not be measured: the usual two packets and a little. */
const USUAL = 2112
/**
 * An encoder of AAC begins a little early, each kind by its own amount, and a file has to say by how much, or the sound is late.
 * So a click is made into AAC and back: where it comes out, less where it went in. In samples.
 */
export async function leadOf() {
  if (typeof window.AudioDecoder === 'undefined') return USUAL
  const at = 6000, length = 12000, loud = (i) => (i >= at && i < at + 64 ? 0.9 * Math.sin(((i - at) * Math.PI) / 8) * (1 - (i - at) / 64) : 0)
  const { config, samples } = await encoded(length, (from, n, data) => { for (let i = 0; i < n; i += 1) data[i] = data[n + i] = loud(from + i) })
  const heard = []
  let failed = false
  const decoder = new window.AudioDecoder({ output: (data) => { const one = new Float32Array(data.numberOfFrames); data.copyTo(one, { planeIndex: 0, format: 'f32-planar' }); heard.push(one); data.close() }, error: () => { failed = true } })
  try {
    decoder.configure({ codec: AAC.codec, sampleRate: RATE, numberOfChannels: 2, description: config })
    for (const [i, { data }] of samples.entries()) decoder.decode(new window.EncodedAudioChunk({ type: 'key', timestamp: Math.round((i * FRAME * 1e6) / RATE), data }))
    await decoder.flush()
  } catch { failed = true } finally { if (decoder.state !== 'closed') decoder.close() }
  const all = new Float32Array(heard.reduce((sum, one) => sum + one.length, 0))
  heard.reduce((from, one) => { all.set(one, from); return from + one.length }, 0)
  return failed ? USUAL : lagOf(all, loud, at, 64) ?? USUAL
}
/** Where a sound that began at `at` is found in `heard`, as an offset in samples; null when it is not there. Pure. */
export function lagOf(heard, was, at, long, most = 5000) {
  let best = [0, null]
  for (let lag = 0; lag <= most && at + lag + long <= heard.length; lag += 1) { let sum = 0; for (let i = 0; i < long; i += 1) sum += heard[at + lag + i] * was(at + i); if (sum > best[0]) best = [sum, lag] }
  return best[0] > 1 ? best[1] : null
}

/** An AudioBuffer as a track for the file (mp4.mjs). */
export async function soundTrack(sound) {
  const skip = await leadOf(), { left, right } = { left: sound.getChannelData(0), right: sound.getChannelData(1) }
  // (as much silence after it as came before it, so that its last moment is in the file too)
  const { config, samples } = await encoded(sound.length + skip, (from, n, data) => { data.set(left.subarray(from, from + n), 0); data.set(right.subarray(from, from + n), n) })
  return { kind: 'audio', clock: RATE, rate: RATE, channels: 2, bitrate: BITS, config, samples, skip, long: sound.length }
}
export const AAC_AS = AAC
