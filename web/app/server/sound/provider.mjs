// The one door to whoever makes music from words: Google's Lyria 4, by its generateContent address
// (ai.google.dev/gemini-api/docs/music-generation, read 2026-12-23). One request, one finished piece as a WAV file. The key goes
// into a header of this one request and nowhere else: not into the address, a log, an error or an answer. The words are the
// ones musicOrder wrote (api/common/music-wish.mjs), whatever was asked for. Pure but for the fetch it is given.
//
//   askForMusic({ model, key, order }, { fetch, signal }) → { wav, instrumental, bpm } | throws MusicError
export class MusicError extends Error { constructor(code, message, { sent = true } = {}) { super(message); this.name = 'MusicError'; this.code = code; this.sent = sent } }
export const MUSIC_HOST = 'https://generativelanguage.googleapis.com'
/** It took 18 to 36 seconds in December 2026. */
export const MUSIC_WAIT_MS = 180_000
/** 5 minutes of stereo at 48,000 samples a second, in base64, and some words. */
const MOST_BYTES = 90_000_000

export function musicRequest({ model, key, order }) {
  return {
    url: `${MUSIC_HOST}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    options: { method: 'POST', redirect: 'error', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: order }] }], generationConfig: { responseFormat: { audio: { mimeType: 'AUDIO_WAV' } } } }) },
  }
}

export async function askForMusic({ model, key, order }, { fetch, signal = AbortSignal.timeout(MUSIC_WAIT_MS) }) {
  const { url, options } = musicRequest({ model, key, order })
  let answer
  try { answer = await fetch(url, { ...options, signal }) } catch { throw new MusicError('unreachable', 'The music service did not answer.') }
  // what a provider says of an error can hold anything: only its number is kept
  if (!answer.ok) throw new MusicError(answer.status === 429 ? 'busy' : 'failed', `The music service answered ${Number(answer.status) || 0}.`)
  if (Number(answer.headers?.get?.('content-length')) > MOST_BYTES) throw new MusicError('failed', 'The music service sent too much.')
  let said
  try { said = await answer.json() } catch { throw new MusicError('failed', 'The music service sent something that is not an answer.') }
  const parts = said?.candidates?.[0]?.content?.parts ?? [], sound = parts.find((part) => part?.inlineData?.data)?.inlineData, words = parts.filter((part) => typeof part?.text === 'string').map((part) => part.text).join('\n')
  // it answers 200 without sound when it would rather not
  if (!sound) throw new MusicError(said?.promptFeedback?.blockReason || said?.candidates?.[0]?.finishReason ? 'declined' : 'failed', 'The music service sent no music.')
  if (!/wav/i.test(sound.mimeType || '')) throw new MusicError('failed', 'The music service sent another kind of sound.')
  return { wav: Buffer.from(sound.data, 'base64'), instrumental: /\bis_instrumental:\s*true\b/i.test(words), bpm: Number(/\bbpm:\s*([\d.]+)/i.exec(words)?.[1]) || null }
}
