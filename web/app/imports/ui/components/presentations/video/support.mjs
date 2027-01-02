// What this browser can make of a video, asked before anybody waits for one. H.264 and AAC are what plays everywhere, and not every
// browser can write both: Firefox writes no AAC, nor does any browser on Linux. Then the picture alone is offered, and said so.
import { AAC_AS } from './sound.mjs'

const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']
/**
 * How good every picture is, where the browser lets a page say that (`even`): a still one takes next to nothing and a flight what it
 * needs, so a film is a quarter as large as at a steady rate that looks the same in its quickest moments. H.264's own measure, 0 to 51,
 * less is better. A picture that stands by itself is better than the rest: what stands still after it is taken from it, and with less a light
 * ground gets patches of green and pink. Measured on five presentations (docs/presentation-video.md, How large a file is).
 */
const QUALITY = Object.freeze({ key: 16, rest: 26 })
/** Bits a second where it does not: what makes 19 of 20 pictures as good as that. */
const BITS = 4e6
export const videoAs = ({ codec, even = false }, { width, height }, fps) => ({ codec, width, height, framerate: fps, ...(even ? { bitrateMode: 'quantizer' } : { bitrate: BITS }), latencyMode: 'quality', avc: { format: 'avc' } })
/** What goes with each picture. key: one that stands by itself */
export const pictureAs = ({ even = false }, key) => ({ keyFrame: key, ...(even && { avc: { quantizer: key ? QUALITY.key : QUALITY.rest } }) })
/** How large a file gets, in words. rate: the bytes a second its pictures take (make.mjs weighed), or null where nobody weighed them: then the most it can be */
export function sizeWords(seconds, { rate = null, sound = true } = {}) {
  const mb = ((rate ?? BITS / 8) + (sound ? AAC_AS.bitrate / 8 : 0)) * seconds / 1e6, by = mb < 20 ? 1 : 5
  return `${rate === null ? 'up to' : 'about'} ${Math.max(1, (rate === null ? Math.ceil : Math.round)(mb / by) * by)} MB`
}
export const NO_VIDEO = 'This browser can\'t make a video. Open this slate in Chrome, Edge or Safari on a computer, and it can be made there.'
/** A browser gives no page without https (or localhost) its encoders: another browser would not help, another address does. */
export const NOT_SECURE = 'Browsers make videos only at an address that begins with https://. This one does not. Whoever looks after this server can give it one.'
export const NO_SOUND = 'This browser can make the picture, but not the sound. For a video with sound, open this slate in Chrome or Edge on a Mac or Windows computer, or in Safari 26.'

/** → { codec: what the picture is made with, or null, even: whether every picture can be as good as the next, sound: whether AAC can be made } */
export async function whatItMakes(size, fps, win = globalThis) {
  if (typeof win.VideoEncoder === 'undefined' || typeof win.VideoFrame === 'undefined') return { codec: null, even: false, sound: false }
  const can = async (Encoder, as) => { try { return Boolean((await Encoder.isConfigSupported(as)).supported) } catch { return false } }
  let codec = null
  for (const one of CODECS) if (await can(win.VideoEncoder, videoAs({ codec: one }, size, fps))) { codec = one; break }
  const even = Boolean(codec) && await can(win.VideoEncoder, videoAs({ codec, even: true }, size, fps))
  return { codec, even, sound: Boolean(codec) && typeof win.AudioEncoder !== 'undefined' && typeof win.AudioData !== 'undefined' && await can(win.AudioEncoder, AAC_AS) }
}
/** What to tell somebody for whom whatItMakes found no codec. */
export const whyNoVideo = (win = globalThis) => (win.isSecureContext === false ? NOT_SECURE : NO_VIDEO)
