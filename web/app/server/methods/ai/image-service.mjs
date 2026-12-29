// The built-in image service (the key an administrator adds in Admin, AI control), for everything that has it make a picture:
// Generating images and a presentation's pictures (methods/stabilityai.js) and an infographic's (infographics/meteor.js).
// One picture is asked for. What is no picture is an error in plain words, never an answer: the person is charged for a picture only.
import { IMAGE_TIME_MS, ImageConnectionError, imageKind, inTime, reasonIn, refusesRequest } from './image-connection.mjs'

/** → Buffer, or an ImageConnectionError. made: the service made one, which we pay for, though nobody can use it. */
export async function askImageService({ endpoint, apiKey, prompts, width, height }, { fetch: fetcher, timeoutMs = IMAGE_TIME_MS }) {
  let response, json
  try {
    [response, json] = await inTime(timeoutMs, async (signal) => {
      const answer = await fetcher(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { 'Content-Type': 'application/json', Authorization: apiKey },
        body: JSON.stringify({ height, width, text_prompts: prompts.map((text) => ({ text, weight: 1 })) }),
      })
      return [answer, await answer.json().catch((error) => { if (signal.aborted) throw error; return null })]
    })
  } catch (error) {
    throw new ImageConnectionError(error.name === 'AbortError' ? 'The image service did not answer in time.' : 'Slatebox could not reach the image service.', { outage: true })
  }
  // The response carries the images as base64: only its outcome is logged.
  const said = typeof json?.message === 'string' && json.message ? json.message.slice(0, 300) : null
  console.log('stability answered', { status: response.status, images: json?.artifacts?.length ?? 0, message: said }) // eslint-disable-line no-console
  // {"id":"...","message":"Invalid prompts detected","name":"invalid_prompts"}
  if (response.ok === false) throw refusesRequest(response.status, json) ? new ImageConnectionError(said || 'The image service did not take this request.', { refused: true, billed: false, ...reasonIn(json) }) : new ImageConnectionError(`The image service answered HTTP ${response.status}.`, { outage: true, billed: false, ...reasonIn(json) })
  // each: { base64, finishReason: 'SUCCESS' | 'CONTENT_FILTERED' | 'ERROR' }. A filtered one is there, and blurred.
  const all = (Array.isArray(json?.artifacts) ? json.artifacts : []).filter((one) => typeof one?.base64 === 'string' && one.base64)
  const good = all.find((one) => !one.finishReason || one.finishReason === 'SUCCESS')
  if (!good && all.some((one) => one.finishReason === 'CONTENT_FILTERED')) throw new ImageConnectionError('The image service blurred this picture, so it was not used. Say it another way.', { made: true, refused: true })
  if (!good) throw new ImageConnectionError('The image service answered without a picture.', { outage: true })
  const bytes = Buffer.from(good.base64, 'base64')
  if (!imageKind(bytes)) throw new ImageConnectionError('The image service answered with something that is not a picture.', { made: true, outage: true })
  return bytes
}
