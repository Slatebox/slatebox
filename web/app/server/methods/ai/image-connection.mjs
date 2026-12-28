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

export class ImageConnectionError extends Error {}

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
export async function generateImages(connection, { prompt, width = 512, height = 512, quality = null }, { fetch: fetcher, timeoutMs = 120000 }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    const { headers, query } = authFor(connection)
    response = await fetcher(withQuery(`${connection.baseUrl.replace(/\/+$/, '')}/images/generations`, query), {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        // the key as the provider wants it: a bearer key unless an administrator's provider says otherwise
        ...headers,
      },
      body: JSON.stringify(imageRequestBody(connection, { prompt, width, height, quality })),
    })
  } catch (error) {
    if (error.name === 'ResponseTooLarge') throw new ImageConnectionError(error.message)
    throw new ImageConnectionError(error.name === 'AbortError' ? 'The image endpoint did not answer in time.' : 'Slatebox could not reach the image endpoint.')
  } finally {
    clearTimeout(timer)
  }
  let json = null
  try {
    json = await response.json()
  } catch {}
  if (!response.ok) throw new ImageConnectionError(`The image endpoint answered HTTP ${response.status}.`)
  const images = (json?.data || []).map((item) => item?.b64_json).filter((b64) => typeof b64 === 'string' && b64)
  if (!images.length) throw new ImageConnectionError('The image endpoint answered without an image.')
  // one image was asked for: an endpoint that sends more does not get more stored
  const buffer = Buffer.from(images[0], 'base64')
  // only a real picture of a picture's size is stored: an endpoint cannot use Slatebox as file hosting
  if (buffer.length > MAX_IMAGE_BYTES) throw new ImageConnectionError('The image endpoint sent an image that is too large.')
  if (!imageKind(buffer)) throw new ImageConnectionError('The image endpoint answered with something that is not a PNG, JPEG or WebP image.')
  const out = [buffer]
  // the answer's token usage, for a picture priced from its tokens (not an element: callers store out[0])
  Object.defineProperty(out, 'usage', { value: imageUsage(json), enumerable: false })
  return out
}
