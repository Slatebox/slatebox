// "Test" for a model that makes pictures (server/methods/ai/connection-check.mjs): it was asked to talk, so a healthy one read as broken
// (2026-12-29). It is asked for a picture without saying of what: the service checks the key and the model, refuses, and nothing is made.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { checkResultText } from '../web/app/imports/ui/pages/admin/ai/catalog-view.mjs'
import { checkConnection, keysBegin, madeUpKey } from '../web/app/server/methods/ai/connection-check.mjs'

const KEY = 'secret-key-123456', NO_PROMPT = [400, { error: { message: "Missing required parameter: 'prompt'." } }]
/** An image service: it knows the key and the model, has no chat, and makes a picture of whatever is described. */
function service({ models = ['paint-1'], listed = models, picture = null, bodyFirst = false, chat = null } = {}) {
  const seen = []
  const fetch = async (url, { method, headers, body }) => {
    const path = new URL(url).pathname.replace('/v1', ''), asked = body ? JSON.parse(body) : null
    seen.push({ path, method, asked })
    const [status, json] = path === '/models' ? (listed ? [200, { data: listed.map((id) => ({ id })) }] : [404, {}])
      : path === '/chat/completions' && chat ? chat : path !== '/images/generations' ? [404, { error: { message: 'Not found' } }]
        : bodyFirst && !asked.prompt ? NO_PROMPT : headers.Authorization !== `Bearer ${KEY}` ? [401, { error: { message: `bad key ${headers.Authorization}` } }]
          : picture ? picture
            : !models.includes(asked.model) ? [404, { error: { message: `The model ${asked.model} does not exist.` } }]
              : asked.prompt ? [200, { data: [{ b64_json: 'AAAA' }] }] : NO_PROMPT
    return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } })
  }
  return { seen, check: (more = {}) => checkConnection({ name: 'x', type: 'openai-compatible', baseUrl: 'https://pictures.example/v1', model: 'paint-1', apiKey: KEY, capabilities: { images: true, tools: false }, ...more }, { fetch }) }
}
const FREE = 'No picture was made, so this test cost nothing.'

test('a healthy model that only makes pictures is connected, is never asked to talk, and nothing is made', async () => {
  // some services answer a request that lacks something with the whole of it
  const REPEATS = [422, { detail: [{ type: 'missing', loc: ['body', 'prompt'], msg: 'Field required', input: { model: 'paint-1' } }] }]
  for (const [known, given] of [
    ['paint-1 is among its models.', {}], ['paint-1 is among its models.', { picture: REPEATS }],
    ['It lists no models: make a picture to see whether paint-1 works.', { listed: null }],
    ['paint-1 is not in its model list: make a picture to see whether it works.', { listed: ['other'] }],
  ]) {
    const s = service(given), out = await s.check()
    assert.deepEqual([out.ok, out.message], [true, `Connected. ${known} ${FREE}`])
    // (the second time with a made-up key: refused, so the first one's was looked at)
    assert.deepEqual(s.seen.map(({ path }) => path), ['/models', '/images/generations', '/images/generations'])
    assert.deepEqual(s.seen[1].asked, { model: 'paint-1' }, 'nothing is described, so there is nothing to make')
  }
})

test('what is wrong with it is said: the key, the model, the address, the service', async () => {
  const said = async (given, more) => { const out = await service(given).check(more); assert.equal(out.ok, false); assert.doesNotMatch(JSON.stringify(out), /secret-key|wrong-key/); return out.message }
  // a list anybody may read says nothing about the key
  assert.equal(await said({}, { apiKey: 'wrong-key-wrong-key' }), 'The endpoint did not accept the key.')
  assert.equal(await said({ models: ['paint-2'] }), 'The image service does not know paint-1. paint-1 is not among the models it lists.')
  assert.equal(await said({ picture: [404, { detail: 'Not Found' }] }), 'There is no image service at https://pictures.example/v1. Check the address.')
  assert.equal(await said({ picture: [503, {}] }), 'The image service did not answer (HTTP 503).')
})

test('only the question back or a picture reads as connected: nothing else that comes back does', async () => {
  const said = async (given, more) => { const out = await service(given).check(more); assert.doesNotMatch(JSON.stringify(out), /secret-key/); return [out.ok, out.message] }
  const KEY_NO = [false, 'The endpoint did not accept the key.'], MAKE = 'Make a picture to see whether paint-1 works.'
  for (const body of [{ error: { message: 'API key not valid. Please pass a valid API key.' } }, [{ error: { message: 'API key not valid.' } }]]) assert.deepEqual(await said({ picture: [400, body] }), KEY_NO)
  for (const body of [{}, { error: { message: 'Billing hard limit has been reached' } }, { error: 'Bad Request' }]) {
    assert.deepEqual(await said({ picture: [400, body] }), [false, `The image service turned the test down (HTTP 400) without saying what was missing. ${MAKE}`])
  }
  for (const body of [{}, { error: 'no' }, { data: [] }, { data: [{ b64_json: '' }] }, null]) assert.deepEqual(await said({ picture: [200, body] }), [false, `The image service answered, but not with a picture. ${MAKE}`])
  assert.deepEqual(await said({ picture: [200, { data: [{ url: 'https://x.example/1.png' }] }] }), [true, 'Connected. paint-1 made a picture though none was described. Your provider may charge for it.'])
})

test('a wrong key never reads as connected: a made-up one is asked with too, and only a service that refuses that one has looked at the key', async () => {
  const REFUSED = [401, { error: { message: 'Unauthorized' } }], BUSY = [429, { error: { message: 'Too many requests' } }]
  const ALIKE = `The image service answers, but it answers a made-up key the same way, so your key could not be checked. Make a picture to see whether it works. ${FREE}`
  const NOT_NOW = `The image service answers, but your key could not be checked just now. Try again in a moment, or make a picture to see whether it works. ${FREE}`
  const FINE = `Connected. paint-1 is among its models. ${FREE}`
  // door(key, n): what the image service says to the n-th question asked with this key
  for (const [how, door, right, wrong] of [
    ['it looks at the key first', (key) => (key === KEY ? NO_PROMPT : REFUSED), FINE, 'The endpoint did not accept the key.'],
    ['a missing key is refused at once, a wrong one only after the words were read', (key) => (key ? NO_PROMPT : REFUSED), ALIKE, ALIKE],
    ['it needs no key at all', () => NO_PROMPT, ALIKE, ALIKE],
    ['it is busy the second time', (key, n) => (n === 1 ? NO_PROMPT : BUSY), NOT_NOW, NOT_NOW],
    ['it is down the second time', (key, n) => (n === 1 ? NO_PROMPT : [503, {}]), NOT_NOW, NOT_NOW],
    ['it does not answer the second time', (key, n) => (n === 1 ? NO_PROMPT : null), NOT_NOW, NOT_NOW],
  ]) {
    for (const [apiKey, said] of [[KEY, right], ['wrong-key-wrong-key', wrong]]) {
      const asked = []
      const fetch = async (url, { headers }) => {
        if (url.endsWith('/models')) return new Response('{"data":[{"id":"paint-1"}]}')
        const key = headers.Authorization?.replace('Bearer ', '') ?? ''
        asked.push(key)
        const answer = door(key, asked.length)
        if (!answer) throw new Error('connection reset')
        return new Response(JSON.stringify(answer[1]), { status: answer[0] })
      }
      const out = await checkConnection({ baseUrl: 'https://pictures.example/v1', model: 'paint-1', apiKey, capabilities: { images: true, tools: false } }, { fetch })
      assert.deepEqual([out.ok, out.message], [said === FINE, said], `${how}, ${apiKey === KEY ? 'the right key' : 'a wrong key'}`)
      for (const key of asked) assert.ok(!JSON.stringify(out).includes(key), 'neither key is in the answer')
      if (asked.length > 1) assert.ok(asked[1] !== apiKey && asked[1].length === apiKey.length)
    }
  }
  // no key is set, so there is none to vouch for (a server of one's own)
  const own = service({ bodyFirst: true })
  assert.equal((await own.check({ apiKey: '' })).ok, true)
  assert.equal(own.seen.length, 2)
})

test('the made-up key has the shape of the real one and nothing of it, and is another each time', () => {
  const key = 'ss-Soss_0sS0.0s'
  for (let i = 0; i < 200; i += 1) {
    const made = madeUpKey(key)
    assert.match(made, /^[a-z]{2}-[A-Z][a-z]{3}_\d[a-z][A-Z]\d\.\d[a-z]$/)
    for (let at = 0; at < key.length; at += 1) if (/[a-z0-9]/i.test(key[at])) assert.notEqual(made[at], key[at])
  }
  assert.notEqual(madeUpKey(key), madeUpKey(key))
})

// The beginning is a word everybody can read in the service's documentation. It is looked up by the address, never cut out of the key.
const SERVICES = {
  OpenAI: ['https://api.openai.com/v1', 'sk-', 'sk-proj-Ab3dEf6hIj9k'],
  Anthropic: ['https://api.anthropic.com/v1', 'sk-ant-', 'sk-ant-api03-Ab3dEf6h'],
  OpenRouter: ['https://openrouter.ai/api/v1', 'sk-or-v1-', 'sk-or-v1-0a1b2c3d4e5f'],
  'Google Gemini': ['https://generativelanguage.googleapis.com/v1beta/openai', 'AIza', 'AIzaSyAb3dEf6hIj9kLm'],
}
/** The key sent the second time, to a service that refuses a key of the wrong shape at once and looks at the key itself last. */
async function sentTo(baseUrl, apiKey, begin = '') {
  const asked = []
  const fetch = async (url, { headers }) => {
    if (url.endsWith('/models')) return new Response('{"data":[{"id":"paint-1"}]}')
    const key = headers.Authorization.replace('Bearer ', '')
    asked.push(key)
    const [status, json] = key.startsWith(begin) ? NO_PROMPT : [401, { error: { message: 'Unauthorized' } }]
    return new Response(JSON.stringify(json), { status })
  }
  const out = await checkConnection({ baseUrl, model: 'paint-1', apiKey, capabilities: { images: true, tools: false } }, { fetch })
  assert.equal(asked.length, 2)
  return { out, sent: asked[1] }
}
const shape = (key) => key.replace(/[a-z]/g, 'a').replace(/[A-Z]/g, 'A').replace(/\d/g, '0')
const keptOf = (sent, key) => [...key].filter((char, at) => /[a-z0-9]/i.test(char) && sent[at] === char).join('')

for (const [name, [baseUrl, begin, key]] of Object.entries(SERVICES)) {
  test(`${name}: the made-up key begins as every key there does, nothing else of the real one is sent, and a service that looks at the shape first does not read as connected`, async () => {
    assert.equal(keysBegin(baseUrl), begin)
    for (let i = 0; i < 50; i += 1) {
      const { out, sent } = await sentTo(baseUrl, key, begin)
      assert.ok(sent.startsWith(begin))
      assert.equal(shape(sent.slice(begin.length)), shape(key.slice(begin.length)), 'as long, and of the same kinds')
      assert.equal(keptOf(sent.slice(begin.length), key.slice(begin.length)), '')
      assert.equal(out.ok, false)
      assert.match(out.message, /it answers a made-up key the same way, so your key could not be checked/)
      assert.ok(!JSON.stringify(out).includes(sent) && !JSON.stringify(out).includes(key))
    }
  })
}

test('a key whose beginning is not on the list leaves none of its letters in what is sent', async () => {
  for (const [baseUrl, key] of [
    // a service nobody wrote down, also one that only looks like one of the list
    ['https://pictures.example/v1', 'sk-Ab3dEf6hIj9k'], ['https://api.openai.com.example/v1', 'sk-Ab3dEf6hIj9k'], ['https://api.x.ai/v1', 'xai-Ab3dEf6hIj9k'], ['https://constructor/v1', 'sk-Ab3dEf6hIj9k'],
    // a listed service, and a key that begins otherwise there
    ['https://api.openai.com/v1', 'team-Ab3dEf6hIj9k'], ['https://openrouter.ai/api/v1', 'sk-Ab3dEf6hIj9k'], ['https://generativelanguage.googleapis.com/v1beta/openai', 'AQ.Ab3dEf6hIj9k'],
  ]) {
    for (let i = 0; i < 50; i += 1) {
      const { sent } = await sentTo(baseUrl, key)
      assert.equal(keptOf(sent, key), '', baseUrl)
      assert.equal(shape(sent), shape(key))
    }
  }
})

test('an answer too large to read may be a picture that was paid for, and says so', async () => {
  const fetch = async (url) => { if (url.endsWith('/models')) return new Response('{"data":[{"id":"paint-1"}]}'); throw Object.assign(new Error('The answer was too large.'), { name: 'ResponseTooLarge' }) }
  const out = await checkConnection({ baseUrl: 'https://pictures.example/v1', model: 'paint-1', apiKey: KEY, capabilities: { images: true, tools: false } }, { fetch })
  assert.equal(out.ok, false)
  assert.match(out.message, /too large to read. It may be a picture, which your provider may charge for/)
  // the second time, with the made-up key: the key isn't checked, and nothing is said about the cost
  let asked = 0
  const second = async (url) => { if (url.endsWith('/models') || (asked += 1) > 1) return fetch(url); return new Response(JSON.stringify(NO_PROMPT[1]), { status: 400 }) }
  assert.equal((await checkConnection({ baseUrl: 'https://pictures.example/v1', model: 'paint-1', apiKey: KEY, capabilities: { images: true, tools: false } }, { fetch: second })).message,
    'The image service answers, but your key could not be checked just now. Try again in a moment, or make a picture to see whether it works.')
})

test('nobody has said whether it talks: it is asked to talk, and for a picture when it does not', async () => {
  const talks = service({ chat: [200, { choices: [{ message: { tool_calls: [{}] } }] }] })
  assert.deepEqual([(await talks.check({ capabilities: { images: true } })).tools, talks.seen.length], ['yes', 2])
  const s = service(), out = await s.check({ capabilities: { images: true } })
  assert.deepEqual([out.ok, out.chat, s.seen.slice(1, 3).map(({ path }) => path)], [true, 'failed', ['/chat/completions', '/images/generations']])
  const bad = await service({ models: ['paint-2'] }).check({ capabilities: { images: true } })
  assert.deepEqual([bad.ok, bad.message], [false, 'The model did not answer (HTTP 404). paint-1 is not among the models it lists. Asked for a picture: The image service does not know paint-1. paint-1 is not among the models it lists.'])
})

test('an administrator reads what the test could not see', async () => {
  assert.equal(checkResultText({ ...await service({ listed: ['other'] }).check(), latencyMs: 80 }), `Works (80 ms). paint-1 is not in its model list: make a picture to see whether it works. ${FREE}`)
  assert.equal(checkResultText({ ok: true, chat: 'ok', tools: 'yes', message: 'Connected.', latencyMs: 80 }), 'Works (80 ms), tools work')
})

test('one that talks too is asked to talk, as before', async () => {
  for (const capabilities of [{ images: true, tools: true }, {}, undefined]) {
    const s = service()
    assert.match((await s.check({ capabilities })).message, /The model did not answer/)
    assert.equal(s.seen[1].path, '/chat/completions')
  }
})

test('AI control says what a model is set to do when it tests one', () => {
  const read = (file) => readFileSync(new URL(`../web/app/server/ai-control/${file}`, import.meta.url), 'utf8')
  assert.match(read('models.mjs'), /check\(\{ \.\.\.connection, capabilities: model\.capabilities \|\| \{\} \}\)/)
  assert.match(read('keys.mjs'), /capabilities: p\.protocol === 'openai-images' \? \{ images: true, tools: false \} : \{\}/)
})
