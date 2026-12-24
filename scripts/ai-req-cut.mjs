// Runs the real req() (web/app/server/methods/ai/req.js) under plain node, Meteor stubbed, against a local stub that
// answers from a list, and prints what each call was sent with, the AIAudit rows and the log. For answers cut off at the
// cap, and how hard the agent thinks (scripts/ai-default-effort.test.mjs runs it in its
// own process: module hooks register once per process).
import { register } from 'node:module'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

const TARGET = 'server/methods/ai/req.js'
const call = (args) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'respond', arguments: args } }] })
const WHOLE = JSON.stringify({ notes: [{ id: 'n1', description: 'Book the venue' }] })
const LONG = JSON.stringify({ notes: Array.from({ length: 21 }, (_, i) => ({ id: `n${i}`, description: `Step ${i + 1} of how tea came to Europe` })) })
const ANSWERS = {
  whole: { finish: 'stop', message: call(WHOLE) },
  cut: { finish: 'length', message: call(WHOLE.slice(0, 40)) },
  silent: { finish: 'length', message: { role: 'assistant', content: '' } },
  broken: { finish: 'stop', message: call(WHOLE.slice(0, 40)) },
  // TEST, 2026-12-24, a timeline that stayed empty: thinking took the whole cap; then, below the cap, 190 tokens of a broken call
  thoughtOut: { finish: 'length', message: { role: 'assistant', content: '' }, usage: [16384, 16384] },
  shortBroken: { finish: 'stop', message: call(LONG.slice(0, 767)), usage: [15022, 14832] },
}

const usageOf = ([out, thinking] = [50, 0]) => ({ prompt_tokens: 100, completion_tokens: out, total_tokens: 100 + out, completion_tokens_details: { reasoning_tokens: thinking } })

export async function run(appRoot) {
  const root = appRoot.replace(/\/+$/, '') + '/'
  register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: root, targets: [TARGET] } })
  let answers = []
  const seen = []
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => { body += chunk })
    request.on('end', () => {
      const json = JSON.parse(body || '{}')
      seen.push({ effort: json.reasoning_effort ?? null, cap: json.max_completion_tokens ?? json.max_tokens ?? null, roles: json.messages.map((m) => m.role), texts: json.messages.map((m) => m.content) })
      const say = (status, out) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(out)) }
      // as Meta answers: a request that ends with the agent's own words is refused
      if (json.messages.at(-1).role === 'assistant') return say(400, { error: { message: 'the last message must be from the user' } })
      const next = answers.shift() ?? 'whole'
      if (next === 'no-effort') return json.reasoning_effort ? say(400, { error: { message: 'Unsupported parameter: reasoning_effort' } }) : say(200, reply('whole'))
      return say(200, reply(next))
      function reply(name) {
        return { id: 'x', object: 'chat.completion', created: 1, model: json.model, choices: [{ index: 0, finish_reason: ANSWERS[name].finish, message: ANSWERS[name].message }],
          usage: usageOf(ANSWERS[name].usage) }
      }
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`
  const { setProviderSource } = await import(pathToFileURL(root + 'server/methods/ai/connections.mjs').href)
  const { endpointRules } = await import(pathToFileURL(root + 'server/methods/ai/endpoint-policy.mjs').href)
  setProviderSource(() => ({ stub: { _id: 'stub', preset: 'other', label: 'stub', baseUrl, protocol: 'openai-chat', auth: { style: 'bearer' }, toolChoice: 'auto', extraHeaders: {}, status: 'active' } }))

  const audits = []
  const charged = []
  let chosen = null
  let action = null
  const stubs = {
    'meteor/meteor': { Meteor: { isDevelopment: true, settings: { ai: { providerInfraRetries: 0 } }, users: { findOneAsync: async (id) => ({ _id: id }) }, userId: () => 'ana' } },
    'meteor/random': { Random: { id: () => `r${audits.length}${Math.random().toString(36).slice(2, 8)}` } },
    'imports/api/common/models': { AIAudit: { insertAsync: async (row) => { audits.push(row) } } },
    'server/metering/context': { aiRequestGate: () => null, currentAIAction: () => action, chargeProviderCall: async (entry) => { charged.push(entry.absorbed === true ? 'slatebox' : 'person'); return { stop: false } }, absorbedCapReached: async () => false },
    'server/methods/ai/ai-settings': { resolveRequestConnection: async ({ useDefault, useFallback }) => (useDefault || useFallback ? null : chosen) },
    'imports/api/common/utils': { default: { isJSON: (item) => { try { const parsed = JSON.parse(typeof item === 'string' ? item : JSON.stringify(item)); return Boolean(parsed) && typeof parsed === 'object' } catch { return false } } } },
  }
  globalThis.__aiGoldenStub = (key) => stubs[key] || {}
  const { default: req } = await import(pathToFileURL(root + TARGET).href)

  const out = {}
  const log = []
  const warn = console.warn
  console.warn = (...words) => log.push(words.join(' '))
  const scenario = async (name, list, { model = 'muse-ember-1.0', effort, feature = 'generation', surface = feature, route = null, ...request } = {}) => {
    answers = [...list]
    for (const kept of [seen, audits, charged, log]) kept.length = 0
    action = route ? { route } : null
    chosen = {
      ref: 'server:stub', scope: 'server', own: false, feature, surface, provider: 'stub', modelId: `stub:${model}`, rules: endpointRules({ hosted: false, level: 'server' }), label: model,
      connection: { name: 'stub', type: 'stub', baseUrl, model, apiKey: 'sk-test-cut-0000', capabilities: { tools: true }, ...(effort && { reasoningEffort: effort }) },
    }
    const result = await req({
      feature, sdkChat: true, functions: [{ name: 'respond', description: 'draw', parameters: { type: 'object', properties: { notes: { type: 'array', items: { type: 'object' } } } } }],
      function_call: { name: 'respond' }, prompts: [{ role: 'user', content: 'plan our offsite' }], ...request,
    })
    out[name] = { calls: structuredClone(seen), errors: audits.map((row) => row.error ?? row.status), used: audits.map((row) => [row.usage?.outputTokens, row.usage?.reasoningTokens, row.invalidPayloadLength]), charged: [...charged], log: [...log],
      result: { abort: result.abort === true, cut: result.cut === true, text: result.abortMessage ?? null, args: result.toolCall?.arguments ?? null } }
  }
  await scenario('plain', ['whole'])
  await scenario('otherModel', ['whole'], { model: 'gpt-4o-mini' })
  await scenario('said', ['whole'], { effort: 'high' })
  await scenario('cutOnce', ['cut', 'whole'])
  await scenario('cutAlways', ['cut', 'cut', 'cut', 'cut', 'cut'])
  await scenario('silentAlways', ['silent', 'silent', 'silent', 'silent'])
  await scenario('cutOther', ['cut', 'cut', 'cut'], { model: 'gpt-4o-mini' })
  await scenario('cutHigh', ['cut', 'cut', 'cut', 'cut'], { effort: 'high' })
  await scenario('broken', ['broken', 'whole'])
  await scenario('brokenAlways', ['broken', 'broken', 'broken', 'broken'])
  await scenario('asOnTest', ['thoughtOut', 'shortBroken', 'whole'])
  await scenario('noEffort', ['no-effort'])
  console.warn = warn
  server.close()
  return out
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(JSON.stringify(await run(process.argv[2] || new URL('../web/app/', import.meta.url).pathname), null, 2) + '\n')
}
