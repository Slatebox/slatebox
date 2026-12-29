// "Test connection": can Slatebox reach this endpoint, does it accept the key, which models does
// it list (where it lists them), does the chosen model answer, and does it call tools (which the
// canvas features need). Two small requests at most, plus the model list. A model that only makes
// pictures is not asked to talk: it is asked for a picture without saying of what, which the service
// refuses after it looked at the key and the model, so no picture is made or paid. One that makes pictures and may talk too
// (tools not set) is asked both. The key is sent only to
// the connection's own address and never appears in the answer.
import { randomInt } from 'node:crypto'
import { authFor, protocolOf, withQuery } from './connection-request.mjs'
import { redactText } from '../../exec/redact.mjs'

const PROBE_TOOL = { name: 'ping', description: 'Call this tool to answer.', parameters: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] } }
const PROBE_PROMPT = 'Call the ping tool with ok set to true.'

// The key and the provider's extra headers as the provider wants them (connection-request.mjs):
// a bearer key, a named header, a query parameter, or Anthropic's x-api-key.
function headersFor(connection) {
  return { 'Content-Type': 'application/json', Accept: 'application/json', ...authFor(connection).headers }
}
const urlFor = (connection, url) => withQuery(url, authFor(connection).query)
const isAnthropic = (connection) => protocolOf(connection) === 'anthropic-messages'

function chatBody(connection, withTools) {
  if (isAnthropic(connection)) {
    return {
      model: connection.model, max_tokens: 64, messages: [{ role: 'user', content: PROBE_PROMPT }],
      ...(withTools && { tools: [{ name: PROBE_TOOL.name, description: PROBE_TOOL.description, input_schema: PROBE_TOOL.parameters }] }),
    }
  }
  return {
    model: connection.model, max_tokens: 64, stream: false, messages: [{ role: 'user', content: PROBE_PROMPT }],
    ...(withTools && { tools: [{ type: 'function', function: PROBE_TOOL }], tool_choice: 'auto' }),
  }
}

const calledTool = (connection, json) => isAnthropic(connection)
  ? Boolean(json?.content?.some?.((part) => part.type === 'tool_use'))
  : Boolean(json?.choices?.[0]?.message?.tool_calls?.length || json?.choices?.[0]?.message?.function_call)

const answered = (connection, json) => isAnthropic(connection)
  ? Array.isArray(json?.content)
  : Array.isArray(json?.choices) && json.choices.length > 0

// a provider's error text, without the key, any key-like value or a query string (spec 6.2)
const scrub = (text, connection) => redactText(text, { keys: [connection.apiKey], max: 300 })

/**
 * A model id as a provider's model list gives it, as a request names it: Google's OpenAI-compatible list says
 * "models/gemini-4-neon" for the model a request calls "gemini-4-neon" (2026-12-03: the key test said Neon was not
 * listed while it answered). Pure.
 */
export const listedModelId = (id) => (typeof id === 'string' && id.startsWith('models/') ? id.slice('models/'.length) : id)

async function call(fetcher, url, init, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetcher(url, { ...init, redirect: 'error', signal: controller.signal })
    let json = null
    try {
      json = await response.json()
    } catch {}
    return { status: response.status, ok: response.ok, json }
  } catch (error) {
    return { status: null, ok: false, json: null, ...(error.name === 'ResponseTooLarge' && { tooLarge: true }), error: error.name === 'AbortError' ? 'timeout' : (['EndpointRefused', 'ResponseTooLarge'].includes(error.name) ? redactText(error.message) : 'unreachable') }
  } finally {
    clearTimeout(timer)
  }
}

function unreachableMessage(connection, result) {
  if (result.error === 'timeout') return `${connection.baseUrl} did not answer in time.`
  if (result.error && result.error !== 'unreachable') return result.error
  let host = ''
  try {
    host = new URL(connection.baseUrl).hostname
  } catch {}
  const hint = /^(localhost|127\.|\[::1\])/.test(host)
    ? ' Inside the Slatebox container, localhost is the container itself: use host.docker.internal for a model on the host.'
    : ''
  return `Slatebox could not reach ${connection.baseUrl}. Check the address and that the model server is running.${hint}`
}

/** Whether the model is set to make pictures, and set (or not) to work on the canvas (its capabilities in the settings). */
const paints = (connection) => connection.capabilities?.images === true
const onlyPaints = (connection) => paints(connection) && connection.capabilities.tools === false

const askForPicture = (connection, { base, fetcher, timeoutMs }) => call(fetcher, urlFor(connection, `${base}/images/generations`), { method: 'POST', headers: headersFor(connection), body: JSON.stringify({ model: connection.model }) }, timeoutMs)
// (some answer with a list of one)
const saidBy = ({ json }) => { const said = Array.isArray(json) ? json[0] : json; return JSON.stringify([said?.error, said?.detail, said?.message]) }
const asksWhat = (asked) => [400, 422].includes(asked.status) && /\bprompt\b/i.test(saidBy(asked))
// (some services say so with 400)
const refusesKey = (asked) => [401, 403].includes(asked.status) || (!asked.ok && !asksWhat(asked) && /\bapi[ _-]?key\b|\bcredentials?\b|\bunauthenticated\b|\bunauthori[sz]ed\b|\bauthentication\b/i.test(saidBy(asked)))
const holdsPicture = ({ json }) => Array.isArray(json?.data) && json.data.some((one) => [one?.b64_json, one?.url].some((value) => typeof value === 'string' && value.length > 0))

const KINDS = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
// How every key of a service begins, as that service writes it in its own documentation (read 2026-12-29). A service that is not here
// has none: for xAI, Groq and Fireworks AI no beginning was found written by the service itself.
const KEYS_BEGIN = Object.freeze({
  'api.openai.com': 'sk-',
  'api.anthropic.com': 'sk-ant-',
  'openrouter.ai': 'sk-or-v1-',
  'generativelanguage.googleapis.com': 'AIza',
})
/** The beginning on that list for the service at this address, or '' */
export function keysBegin(baseUrl) {
  try { const { hostname } = new URL(baseUrl); return Object.hasOwn(KEYS_BEGIN, hostname) ? KEYS_BEGIN[hostname] : '' } catch { return '' }
}

/**
 * A key nobody has, as long as this one and with the same kinds of characters in the same places. Nothing of the real one is in it:
 * begin (keysBegin) is what every key of that service starts with, written here from the list and never cut out of the key, so that a
 * service that looks at the shape first goes on to look at the key. A key that starts otherwise has nothing kept.
 */
export function madeUpKey(key, begin = '') {
  const other = (char) => { const kind = KINDS.find((one) => one.includes(char)); return kind ? kind.replace(char, '')[randomInt(kind.length - 1)] : char }
  const real = String(key), start = begin && real.startsWith(begin) ? begin : ''
  return start + Array.from(real.slice(start.length), other).join('')
}

/**
 * The free question for a picture model: a picture, without saying of what. Only the refusal that was meant to happen (what is it to
 * show?) or a picture says that it works; whatever else comes back is said as it is. → { ok, message }
 */
async function checkPictures(connection, { base, fetcher, timeoutMs, listed }) {
  const { model } = connection
  const toFind = `Make a picture to see whether ${model} works.`
  const asked = await askForPicture(connection, { base, fetcher, timeoutMs })
  if (asked.tooLarge) return { ok: false, message: `The image service's answer was too large to read. It may be a picture, which your provider may charge for. ${toFind}` }
  if (asked.status === null) return { ok: false, message: unreachableMessage(connection, asked) }
  if (refusesKey(asked)) return { ok: false, message: 'The endpoint did not accept the key.' }
  if (asked.ok && holdsPicture(asked)) return { ok: true, message: `Connected. ${model} made a picture though none was described. Your provider may charge for it.` }
  if (asked.ok) return { ok: false, message: `The image service answered, but not with a picture. ${toFind}` }
  if (!asksWhat(asked)) {
    const said = saidBy(asked)
    if ([400, 404, 422].includes(asked.status) && (said.includes(model) || /\bmodel\b/i.test(said))) {
      return { ok: false, message: [`The image service does not know ${model}.`, listed === false && `${model} is not among the models it lists.`].filter(Boolean).join(' ') }
    }
    if (asked.status === 404 || asked.status === 405) return { ok: false, message: `There is no image service at ${connection.baseUrl}. Check the address.` }
    if (asked.status === 400 || asked.status === 422) return { ok: false, message: `The image service turned the test down (HTTP ${asked.status}) without saying what was missing. ${toFind}` }
    return { ok: false, message: `The image service did not answer (HTTP ${asked.status}).` }
  }
  // It may look at what is asked before it looks at the key. The same question with a key nobody has tells: a service that refuses
  // that one has looked at the key of the first.
  if (connection.apiKey) {
    const other = await askForPicture({ ...connection, apiKey: madeUpKey(connection.apiKey, keysBegin(connection.baseUrl)) }, { base, fetcher, timeoutMs })
    if (!refusesKey(other)) {
      const alike = asksWhat(other) || other.ok
      return { ok: false, message: `The image service answers, but ${alike ? 'it answers a made-up key the same way, so your key could not be checked. Make a picture to see whether it works.' : 'your key could not be checked just now. Try again in a moment, or make a picture to see whether it works.'}${other.ok || other.tooLarge ? '' : ' No picture was made, so this test cost nothing.'}` }
    }
  }
  // nor may it have looked at the model: only the list says for sure that it has this one
  const known = listed ? `${model} is among its models.` : listed === false ? `${model} is not in its model list: make a picture to see whether it works.` : `It lists no models: make a picture to see whether ${model} works.`
  return { ok: true, message: `Connected. ${known} No picture was made, so this test cost nothing.` }
}

/**
 * connection: a normalised connection with its key. options: { fetch (one that applies the
 * endpoint rules), timeoutMs }.
 * → { ok, reachable, models: string[] | null, modelListed: boolean | null, chat: 'ok'|'failed',
 *     tools: 'yes'|'no'|'unknown', message }
 */
export async function checkConnection(connection, { fetch: fetcher, timeoutMs = 20000 }) {
  const base = connection.baseUrl.replace(/\/+$/, '')
  const headers = headersFor(connection)
  const out = { ok: false, reachable: false, models: null, modelListed: null, chat: 'failed', tools: 'unknown', message: '' }

  const listed = await call(fetcher, urlFor(connection, `${base}/models`), { method: 'GET', headers }, timeoutMs)
  if (listed.status === null && listed.error) {
    out.message = unreachableMessage(connection, listed)
    return out
  }
  out.reachable = true
  if (listed.status === 401 || listed.status === 403) {
    out.message = 'The endpoint did not accept the key.'
    return out
  }
  const ids = Array.isArray(listed.json?.data) ? listed.json.data.map((m) => listedModelId(m?.id)).filter((id) => typeof id === 'string') : null
  if (listed.ok && ids) {
    out.models = ids.slice(0, 200)
    out.modelListed = connection.model ? ids.includes(connection.model) : null
  }
  if (!connection.model) {
    out.ok = listed.ok
    out.message = listed.ok ? 'Connected. Choose a model.' : `The endpoint answered HTTP ${listed.status} for its model list.`
    return out
  }

  const asPainter = () => checkPictures(connection, { base, fetcher, timeoutMs, listed: out.modelListed })
  if (onlyPaints(connection)) return { ...out, ...await asPainter() }

  const chatUrl = urlFor(connection, isAnthropic(connection) ? `${base}/messages` : `${base}/chat/completions`)
  let probe = await call(fetcher, chatUrl, { method: 'POST', headers, body: JSON.stringify(chatBody(connection, true)) }, timeoutMs)
  if (probe.status === null) {
    out.message = unreachableMessage(connection, probe)
    return out
  }
  if (probe.status === 401 || probe.status === 403) {
    out.message = 'The endpoint did not accept the key.'
    return out
  }
  const errorText = scrub(probe.json?.error?.message ?? probe.json?.error ?? '', connection)
  if (!probe.ok && /tool|function/i.test(errorText)) {
    out.tools = 'no'
    probe = await call(fetcher, chatUrl, { method: 'POST', headers, body: JSON.stringify(chatBody(connection, false)) }, timeoutMs)
  } else if (probe.ok && answered(connection, probe.json)) {
    out.tools = calledTool(connection, probe.json) ? 'yes' : 'unknown'
  }
  if (!probe.ok || !answered(connection, probe.json)) {
    const notServed = out.modelListed === false ? ` ${connection.model} is not among the models it lists.` : ''
    out.message = `The model did not answer (HTTP ${probe.status}).${notServed}`
    // set to make pictures, and nobody has said whether it talks: it may only make pictures
    if (!paints(connection) || connection.capabilities.tools === true) return out
    const painted = await asPainter()
    return { ...out, ok: painted.ok, message: painted.ok ? painted.message : `${out.message} Asked for a picture: ${painted.message}` }
  }
  out.chat = 'ok'
  out.ok = true
  const notes = []
  if (out.modelListed === false) notes.push(`${connection.model} is not in the endpoint's model list, but it answered.`)
  if (out.tools === 'no') notes.push('This model does not call tools, so conversation, drafts and presentations cannot use it. It can still serve other features.')
  if (out.tools === 'unknown') notes.push('The model answered without calling the test tool. Features that edit the canvas may not work with it.')
  out.message = ['Connected.', ...notes].join(' ')
  return out
}

/**
 * The models a connection lists (ai.models.discover): GET <base>/models, OpenAI-compatible
 * providers only, through the guarded fetch (no redirects). Writes nothing.
 * → { ok, models: [{ id, ownedBy? }], message }
 */
export async function listModels(connection, { fetch: fetcher, timeoutMs = 20000 }) {
  if (protocolOf(connection) !== 'openai-chat') return { ok: false, models: [], message: 'Only OpenAI-compatible providers list their models.' }
  const base = connection.baseUrl.replace(/\/+$/, '')
  const listed = await call(fetcher, urlFor(connection, `${base}/models`), { method: 'GET', headers: headersFor(connection) }, timeoutMs)
  if (listed.status === null) return { ok: false, models: [], message: unreachableMessage(connection, listed) }
  if (listed.status === 401 || listed.status === 403) return { ok: false, models: [], message: 'The endpoint did not accept the key.' }
  if (!listed.ok || !Array.isArray(listed.json?.data)) return { ok: false, models: [], message: `The endpoint answered HTTP ${listed.status} for its model list.` }
  const models = listed.json.data
    .filter((m) => typeof m?.id === 'string' && m.id.length <= 200 && !/[\r\n]/.test(m.id))
    .slice(0, 500)
    .map((m) => ({ id: listedModelId(m.id), ...(typeof m.owned_by === 'string' && { ownedBy: m.owned_by.slice(0, 80) }) }))
  return { ok: true, models, message: `${models.length} model${models.length === 1 ? '' : 's'} listed.` }
}
