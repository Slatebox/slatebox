// What this browser can make of a video, asked before anybody waits for one. H.264 and AAC are what plays everywhere, and not every
// browser can write both: Firefox writes no AAC, nor does any browser on Linux. Then the picture alone is offered, and said so.
import { AAC_AS } from './sound.mjs'

const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']
/** Bits a second: a little more than the places that show films keep, so that they have a good one to work from. */
const BITS = 10e6
export const videoAs = (codec, { width, height }, fps) => ({ codec, width, height, framerate: fps, bitrate: BITS, latencyMode: 'quality', avc: { format: 'avc' } })
/** How large a file gets, in MB, in words: the most the encoder may take. Most films are half of it. */
export const sizeWords = (seconds) => `up to ${Math.max(1, Math.ceil((BITS + 192e3) * seconds / 8e6 / 5) * 5)} MB`
export const NO_VIDEO = 'This browser can\'t make a video. Open this slate in Chrome, Edge or Safari on a computer, and it can be made there.'
/** A browser gives no page without https (or localhost) its encoders: another browser would not help, another address does. */
export const NOT_SECURE = 'Browsers make videos only at an address that begins with https://. This one does not. Whoever looks after this server can give it one.'
export const NO_SOUND = 'This browser can make the picture, but not the sound. For a video with sound, open this slate in Chrome or Edge on a Mac or Windows computer, or in Safari 26.'

/** → { codec: what the picture is made with, or null, sound: whether AAC can be made } */
export async function whatItMakes(size, fps, win = globalThis) {
  if (typeof win.VideoEncoder === 'undefined' || typeof win.VideoFrame === 'undefined') return { codec: null, sound: false }
  const can = async (Encoder, as) => { try { return Boolean((await Encoder.isConfigSupported(as)).supported) } catch { return false } }
  let codec = null
  for (const one of CODECS) if (await can(win.VideoEncoder, videoAs(one, size, fps))) { codec = one; break }
  return { codec, sound: Boolean(codec) && typeof win.AudioEncoder !== 'undefined' && typeof win.AudioData !== 'undefined' && await can(win.AudioEncoder, AAC_AS) }
}
/** What to tell somebody for whom whatItMakes found no codec. */
export const whyNoVideo = (win = globalThis) => (win.isSecureContext === false ? NOT_SECURE : NO_VIDEO)
