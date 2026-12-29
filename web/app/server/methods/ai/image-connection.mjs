// Generating an image through a chosen connection: the OpenAI images API
// (POST <base>/images/generations), which OpenAI and many hosts and local servers serve.
// Only a connection marked as able to make images is called (connections.mjs capabilityGap).
import { authFor, withQuery } from './connection-request.mjs'

const SIZES = [256, 512, 1024]
const nearest = (value) => SIZES.reduce((best, size) => (Math.abs(size - value) < Math.abs(best - value) ? size : best), 512)

// OpenAI's GPT Image models (gpt-image-1, gpt-image-2, gpt-image-2.6-flare, ...) take a different body from the
// older images API (2026-12-03, a real call): no response_format (they always answer b64_json, and refuse the field
// with "Unknown parameter"), sizes of 1024x1024, 1536x1024 or 1024x1536 only (256 and 512 are "below the current
// minimum pixel budget"), and a quality (low, medium, high or auto; OpenAI's default is auto, the dearest it picks).
// They answer with token usage, so a picture is priced from its tokens (the model's prices in AI control). Every
// other image endpoint keeps the body it always had.
const GPT_IMAGE = /^gpt-image(?:-|$)/i
/** The qualities a GPT Image model takes. */
export const IMAGE_QUALITIES = Object.freeze(['low', 'medium', 'high', 'auto'])
/** Whether a connection's model is one of OpenAI's GPT Image models (its name, after any vendor prefix). */
export const isGptImage = (connection) => GPT_IMAGE.test(String(connection?.model || '').split('/').pop())
/** A GPT Image size for a picture of this shape: wide (3:2) or tall (2:3) when it is clearly so, else square. */
export function gptImageSize(width = 1024, height = 1024) {
  const w = Number(width) > 0 ? Number(width) : 1024
  const h = Number(height) > 0 ? Number(height) : 1024
  const ratio = w / h
  if (ratio >= 1.25) return '1536x1024'
  if (ratio <= 0.8) return '1024x1536'
  return '1024x1024'
}

/** The request body for one picture on this connection. quality: one of IMAGE_QUALITIES (GPT Image models only). */
export function imageRequestBody(connection, { prompt, width = 512, height = 512, quality = null } = {}) {
  const base = { model: connection.model, prompt: String(prompt).slice(0, isGptImage(connection) ? 8000 : 2000), n: 1 }
  if (isGptImage(connection)) return { ...base, size: gptImageSize(width, height), ...(IMAGE_QUALITIES.includes(quality) && { quality }) }
  const side = nearest(Math.max(width, height))
  return { ...base, size: `${side}x${side}`, response_format: 'b64_json' }
}

/** The token usage an images answer reports (GPT Image models), as the meter reads usage; null when it has none. */
export function imageUsage(json) {
  const u = json?.usage
  if (!u || typeof u !== 'object') return null
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0)
  const inputTokens = count(u.input_tokens ?? u.prompt_tokens)
  const outputTokens = count(u.output_tokens ?? u.completion_tokens)
  if (!inputTokens && !outputTokens) return null
  return { inputTokens, outputTokens, totalTokens: count(u.total_tokens) || inputTokens + outputTokens, imageInputTokens: count(u.input_tokens_details?.image_tokens) }
}

/**
 * No picture. made: one was made, which whoever runs the connection pays for, though nobody can use it. Why, at most one of:
 * refused: the service did not take what the person asked for, which counts toward their failures in a row (when-made.mjs);
 * outage: the service is out, or does not work as it is set up. Nobody's fault, and nobody waits for it.
 * billed: false when it answered with an error, which costs nothing (no answer at all may still be billed).
 * aboutWords: the answer itself speaks of the words. code: how the service names the reason, for the server's log.
 */
export class ImageConnectionError extends Error {
  constructor(message, { made = false, refused = false, outage = false, billed = true, aboutWords = false, code = '' } = {}) {
    super(message)
    Object.assign(this, { made, refused, outage, billed, aboutWords, code })
  }
}
/** What a person reads while the image service is out: which one, and what it said, is in the server's log. */
export const PICTURES_OUT = "Pictures aren't available right now."
// what an error answer says of itself: its name, code, type and words, wherever the service puts them
const saidIn = (json) => [json?.name, json?.code, json?.type, json?.message, json?.error?.code, json?.error?.type, json?.error?.message, ...(Array.isArray(json?.errors) ? json.errors : [])].filter((one) => typeof one === 'string').join(' ')
const ABOUT_THE_WORDS = /moderat|content[ _-]?(?:policy|filter)|safety (?:system|filter)|invalid[ _]prompts?|flagged/i
/** What an error answer adds to its error: whether it speaks of the words, and its code (never its message, which may repeat them). */
export const reasonIn = (json) => ({
  aboutWords: ABOUT_THE_WORDS.test(saidIn(json)),
  code: [json?.error?.code, json?.code, json?.name, json?.error?.type].filter((one) => typeof one === 'string' && /^[\w.-]{1,60}$/.test(one))[0] ?? '',
})
const ABOUT_THE_ACCOUNT = /billing|quota|insufficient[ _](?:balance|credits?|funds)|payment/i
/**
 * An answer about the request itself: 400 or 422, unless it speaks of the account that asks (OpenAI answers 400 when its credit is
 * used up), and a 403 that says it is about the words. A 403 that doesn't say so counts for the person: nobody waits for it. Any
 * other error is the service's: its key, its credit, too much at once, or down.
 */
export const refusesRequest = (status, json = null) => {
  const said = saidIn(json)
  return status === 403 ? ABOUT_THE_WORDS.test(said) : (status === 400 || status === 422) && (ABOUT_THE_WORDS.test(said) || !ABOUT_THE_ACCOUNT.test(said))
}
/**
 * Why there is no picture, in plain words. What the service itself said (a status, "Invalid prompts detected") is for the
 * server's log, written here with the model's name. Only when the words were refused is there something to change about them.
 * own: 'me' or 'team' on a connection of the person's or their team's: it is named then, with who can look after it, and a refusal
 * that doesn't speak of the words may as well be a wrong model or key. null where the picture is Slatebox's or the operator's to make.
 */
export const whyNoPicture = ({ message, refused = false, outage = false, aboutWords = false, code = '' }, model = '', own = null) => {
  const words = String(message ?? '').trim(), team = own === 'team'
  if (refused || outage) console.warn('[pictures] no picture:', model, words, code)
  if (refused && /another way/i.test(words)) return words
  if (refused && own && !aboutWords) return `${model} didn't take this request. Say it another way, or ${team ? 'ask a team admin to check the model' : 'check the model in your AI settings'}.`
  if (refused) return `${own ? `${model} couldn't make a picture` : "The picture couldn't be made"} from those words. Say it another way.`
  if (outage) return own ? `${model} can't make pictures right now. ${team ? 'Ask a team admin to check it' : 'Check it in your AI settings'}, or try again later.` : PICTURES_OUT
  return words.replace(/([^.!?])$/, '$1.')
}

/** How long a picture is waited for, its whole answer included. */
export const IMAGE_TIME_MS = 120_000
/** ask(signal), given up after ms: an AbortError then, also where what it waits for does not hear the signal. */
export async function inTime(ms, ask) {
  const controller = new AbortController()
  let timer = null
  const late = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(Object.assign(new Error('no answer in time'), { name: 'AbortError' }))
    }, ms)
  })
  try {
    return await Promise.race([ask(controller.signal), late])
  } finally {
    clearTimeout(timer)
  }
}

/** The largest image stored from an endpoint: a 1024px picture fits well inside it. */
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024

/** What a buffer holds, by its first bytes: 'png', 'jpeg', 'webp' or null for anything else. */
export function imageKind(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg'
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return null
}

export const IMAGE_TYPES = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }

/**
 * connection: { baseUrl, model, apiKey? }; request: { prompt, width, height, quality? } (quality: GPT Image models only);
 * options: { fetch (one that applies the endpoint rules), timeoutMs }. → Buffer[] of images, with .usage (the
 * answer's token usage, or null) on the array.
 */
export async function generateImages(connection, { prompt, width = 512, height = 512, quality = null }, { fetch: fetcher, timeoutMs = IMAGE_TIME_MS }) {
  let response, json
  try {
    const { headers, query } = authFor(connection)
    ;[response, json] = await inTime(timeoutMs, async (signal) => {
      const answer = await fetcher(withQuery(`${connection.baseUrl.replace(/\/+$/, '')}/images/generations`, query), {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          // the key as the provider wants it: a bearer key unless an administrator's provider says otherwise
          ...headers,
        },
        body: JSON.stringify(imageRequestBody(connection, { prompt, width, height, quality })),
      })
      return [answer, await answer.json().catch((error) => { if (signal.aborted) throw error; return null })]
    })
  } catch (error) {
    if (error.name === 'ResponseTooLarge') throw new ImageConnectionError(error.message, { outage: true })
    throw new ImageConnectionError(error.name === 'AbortError' ? 'The image endpoint did not answer in time.' : 'Slatebox could not reach the image endpoint.', { outage: true })
  }
  if (!response.ok) throw new ImageConnectionError(`The image endpoint answered HTTP ${response.status}.`, { [refusesRequest(response.status, json) ? 'refused' : 'outage']: true, billed: false, ...reasonIn(json) })
  const images = (json?.data || []).map((item) => item?.b64_json).filter((b64) => typeof b64 === 'string' && b64)
  if (!images.length) throw new ImageConnectionError('The image endpoint answered without an image.', { outage: true })
  // one image was asked for: an endpoint that sends more does not get more stored
  const buffer = Buffer.from(images[0], 'base64')
  // only a real picture of a picture's size is stored: an endpoint cannot use Slatebox as file hosting
  if (buffer.length > MAX_IMAGE_BYTES) throw new ImageConnectionError('The image endpoint sent an image that is too large.', { made: true, outage: true })
  if (!imageKind(buffer)) throw new ImageConnectionError('The image endpoint answered with something that is not a PNG, JPEG or WebP image.', { made: true, outage: true })
  const out = [buffer]
  // the answer's token usage, for a picture priced from its tokens (not an element: callers store out[0])
  Object.defineProperty(out, 'usage', { value: imageUsage(json), enumerable: false })
  return out
}
