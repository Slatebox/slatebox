// Runs the real req() (web/app/server/methods/ai/req.js) under plain node, Meteor stubbed, against a local stub that never answers, and
// stops the ask it belongs to: for scripts/stop-ends-the-run.test.mjs, in a process of its own (module hooks register once per process).
import { register } from 'node:module'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

const TARGET = 'server/methods/ai/req.js'
const DONE = { finish_reason: 'stop', message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'respond', arguments: '{"notes":[]}' } }] } }

async function run(appRoot) {
  const root = appRoot.replace(/\/+$/, '') + '/'
  register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: root, targets: [TARGET] } })
  let answers = false, calls = 0, ended = false, came = () => {}
  const server = createServer((request, response) => {
    request.resume()
    request.on('end', () => {
      calls += 1
      response.on('close', () => { ended = !response.writableEnded })
      if (answers) { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, ...DONE }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } })) }
      came()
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

  const { endsWhenStopped } = await import(pathToFileURL(root + 'server/common/stopped-ask.mjs').href)
  console.warn = () => {}
  const scenario = async ({ stopAt = null, answer = false } = {}) => {
    answers = answer; calls = 0; ended = false; audits.length = 0; charged.length = 0
    const feature = 'generation', surface = feature, model = 'muse-ember-1.0', effort = null
    chosen = {
      ref: 'server:stub', scope: 'server', own: false, feature, surface, provider: 'stub', modelId: `stub:${model}`, rules: endpointRules({ hosted: false, level: 'server' }), label: model,
      connection: { name: 'stub', type: 'stub', baseUrl, model, apiKey: 'sk-test-cut-0000', capabilities: { tools: true }, ...(effort && { reasoningEffort: effort }) },
    }
    let stop = null, answered = false
    const arrived = new Promise((resolve) => { came = resolve }), started = Date.now()
    const ask = endsWhenStopped({ watch: (fn) => { stop = fn; return () => {} }, stopped: () => Object.assign(new Error('Stopped.'), { error: 'stopped' }) }, async () => {
      if (stopAt === 'before') stop()
      const result = await req({
        feature, sdkChat: true, functions: [{ name: 'respond', description: 'draw', parameters: { type: 'object', properties: { notes: { type: 'array', items: { type: 'object' } } } } }],
        function_call: { name: 'respond' }, prompts: [{ role: 'user', content: 'plan our offsite' }],
      })
      // (what every caller does with a call that came to nothing)
      if (result.abort) throw new Error(result.abortMessage)
      answered = true
    }).then(() => null, (error) => error.error ?? error.message)
    if (stopAt === 'under way') { await arrived; stop() }
    const error = await ask
    const ms = Date.now() - started
    await new Promise((resolve) => setTimeout(resolve, 100))
    return { calls, error, ended, ms, answered, charged: [...charged], why: audits.map((row) => row.error ?? row.status) }
  }
  const out = { stopped: await scenario({ stopAt: 'under way' }), before: await scenario({ stopAt: 'before' }), usual: await scenario({ answer: true }) }
  server.closeAllConnections()
  server.close()
  return out
}

process.stdout.write(JSON.stringify(await run(process.argv[2] || new URL('../web/app/', import.meta.url).pathname)) + '\n')
