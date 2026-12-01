// A recorded walkthrough to text, through the speech-to-text connection AI control binds to
// Walkthroughs (walkthrough.listen, which follows Listening to calls while nothing is set for it).
// The bound connection speaks one of the listening protocols (provider-presets.mjs); a recording is
// a whole file, so each protocol's file endpoint is used, on the same host and key:
//   whisper-http          POST <baseUrl>/audio/transcriptions (multipart: file, model,
//                         response_format verbose_json): segments with start and end
//   openai-transcription  the realtime address wss://…/v1/realtime becomes https://…/v1/audio/transcriptions;
//                         Whisper models answer verbose_json (segments), the newer ones json (text only:
//                         the chapters then get their sentences by time, `approximate`)
//   deepgram-listen       wss://…/v1/listen becomes https://…/v1/listen (the audio as the body,
//                         utterances: true): utterances with start and end; Deepgram's documented
//                         mip_opt_out, so nothing recorded is kept to train its models
// The key goes in a header, never the address; a provider's own messages never reach the browser.
// Pure: requests out, segments in.

export const FILE_PROTOCOLS = Object.freeze(['whisper-http', 'openai-transcription', 'deepgram-listen'])

const BEARER = Object.freeze({ style: 'header', name: 'Authorization', prefix: 'Bearer ' })
const TOKEN = Object.freeze({ style: 'header', name: 'Authorization', prefix: 'Token ' })
const BOUNDARY_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

function keyHeaders(auth, apiKey, fallback) {
  if (!apiKey) return {}
  const a = auth && auth.style === 'header' && typeof auth.name === 'string' ? auth : fallback
  return { [a.name]: `${a.prefix ?? ''}${apiKey}` }
}

/** The https address of a socket address (wss → https, ws → http), its path ending changed. */
function httpAddress(baseUrl, from, to) {
  const url = new URL(baseUrl)
  if (url.protocol === 'wss:') url.protocol = 'https:'
  else if (url.protocol === 'ws:') url.protocol = 'http:'
  url.pathname = url.pathname.replace(/\/+$/, '').replace(from, to)
  url.search = ''
  url.hash = ''
  return url
}

function multipart({ fields, file, fileName, type, random }) {
  let boundary = 'slatebox-'
  for (let i = 0; i < 24; i++) boundary += BOUNDARY_CHARS[Math.floor(random() * BOUNDARY_CHARS.length)]
  const enc = new TextEncoder()
  const pieces = []
  for (const [name, value] of fields) pieces.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
  pieces.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${type}\r\n\r\n`))
  pieces.push(file)
  pieces.push(enc.encode(`\r\n--${boundary}--\r\n`))
  const body = new Uint8Array(pieces.reduce((n, p) => n + p.byteLength, 0))
  let at = 0
  for (const p of pieces) { body.set(p, at); at += p.byteLength }
  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}

// Whisper models answer with segments and their times; the newer transcription models only with text.
const segmentsAnswer = (model) => /whisper/i.test(String(model))

/**
 * The request for one recording. connection: { protocol, baseUrl, apiKey, model, auth? };
 * audio: Uint8Array; type: its container type; fileName.
 * → { url, init } for fetch, or throws for a protocol that has no file endpoint
 */
export function fileRequest({ connection, audio, type, fileName, random = Math.random }) {
  const { protocol, baseUrl, apiKey = null, model, auth = null } = connection || {}
  if (protocol === 'whisper-http' || protocol === 'openai-transcription') {
    const url = protocol === 'whisper-http'
      ? `${String(baseUrl).replace(/\/+$/, '')}/audio/transcriptions`
      : httpAddress(baseUrl, /\/realtime$/, '/audio/transcriptions').href
    const verbose = protocol === 'whisper-http' || segmentsAnswer(model)
    const fields = [['model', String(model)], ['response_format', verbose ? 'verbose_json' : 'json']]
    if (verbose) fields.push(['timestamp_granularities[]', 'segment'])
    const { body, contentType } = multipart({ fields, file: audio, fileName, type, random })
    return { url, init: { method: 'POST', headers: { 'Content-Type': contentType, ...keyHeaders(auth, apiKey, BEARER) }, body } }
  }
  if (protocol === 'deepgram-listen') {
    const url = httpAddress(baseUrl, /\/listen$/, '/listen')
    const params = { model: String(model), punctuate: 'true', smart_format: 'true', utterances: 'true', mip_opt_out: 'true' }
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
    return { url: url.href, init: { method: 'POST', headers: { 'Content-Type': type, ...keyHeaders(auth, apiKey, TOKEN) }, body: audio } }
  }
  throw new Error(`${String(protocol).slice(0, 40)} cannot transcribe a recording.`)
}

const toMs = (seconds) => Math.max(0, Math.round((Number(seconds) || 0) * 1000))

/**
 * A provider's answer as segments: { segments: [{ t0, t1, text }] (ms), approximate } where
 * approximate means the answer had words but no times (one segment over the whole recording).
 */
export function parseFile(protocol, json, { durationMs = 0 } = {}) {
  const whole = (text) => {
    const words = String(text || '').trim()
    return { segments: words ? [{ t0: 0, t1: durationMs, text: words }] : [], approximate: Boolean(words) }
  }
  if (protocol === 'deepgram-listen') {
    const utterances = json?.results?.utterances
    if (Array.isArray(utterances) && utterances.length) {
      const segments = utterances
        .filter((u) => typeof u?.transcript === 'string' && u.transcript.trim())
        .map((u) => ({ t0: toMs(u.start), t1: toMs(u.end), text: u.transcript.trim() }))
      return { segments, approximate: false }
    }
    return whole(json?.results?.channels?.[0]?.alternatives?.[0]?.transcript)
  }
  const segments = json?.segments
  if (Array.isArray(segments) && segments.length) {
    return {
      segments: segments
        .filter((s) => typeof s?.text === 'string' && s.text.trim())
        .map((s) => ({ t0: toMs(s.start), t1: toMs(s.end), text: s.text.trim() })),
      approximate: false,
    }
  }
  return whole(json?.text)
}

/**
 * Transcribe one recording. deps: { connection, rules, fetchFor(url, rules) → fetch, audio, type,
 * fileName, durationMs, timeoutMs? }. → { segments, approximate } or throws { code } (provider-<status>,
 * a timeout, an unreadable answer)
 */
export async function transcribeRecording({ connection, rules = null, fetchFor, audio, type, fileName, durationMs, timeoutMs = 120_000 }) {
  const { url, init } = fileRequest({ connection, audio, type, fileName })
  const fetch = fetchFor(url, rules)
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetch(url, { ...init, ...(controller && { signal: controller.signal }) })
    if (!response.ok) throw Object.assign(new Error(`The speech-to-text service answered ${response.status}.`), { code: `provider-${response.status}` })
    let json
    try { json = await response.json() } catch { throw Object.assign(new Error('The speech-to-text answer could not be read.'), { code: 'unreadable' }) }
    return parseFile(connection.protocol, json, { durationMs })
  } finally {
    if (timer) clearTimeout(timer)
  }
}
