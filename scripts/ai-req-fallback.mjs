// Runs the real req() (web/app/server/methods/ai/req.js) under plain node, Meteor stubbed, for a part whose binding
// names its own fallback model (AI control `fallback`), against local stub providers, and prints what each provider
// received, what req() asked AI control for, and the AIAudit rows. scripts/ai-binding-fallback.test.mjs runs it in its
// own process (module hooks register once per process) and checks:
//   - a service error, or an answer the feature cannot use, goes to the fallback once, at once;
//   - our own deadline goes to the fallback only when the caller's deadline leaves room for it;
//   - hedged (hedgeAfterMs): the first usable answer wins and the other call is cancelled; both failing is a failure;
//   - audit rows name the route that answered (routeRole primary, fallback or hedge);
//   - a caller that gives its fallback longer (fallbackDeadline, presentation plans) hears it start (onFallback), and
//     the fallback runs to that later deadline at its own reasoning effort while the part's model keeps its own.
import { register } from 'node:module'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

const TARGETS = ['server/methods/ai/req.js']
const KEY = 'sk-test-fallback-0000-part'
const FALLBACK_KEY = 'sk-test-fallback-1111-second'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const ok = (response, model, text = 'ok') => {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model, choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ text }) } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }))
}

export async function run(appRoot) {
  const root = appRoot.replace(/\/+$/, '') + '/'
  register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: root, targets: TARGETS } })
  const seen = []
  // paths: /busy (503), /bad (an answer the feature turns down), /slow (answers after 1.6 s), /slowbusy (503 after 0.4 s), /v1 (ok)
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => { body += chunk })
    request.on('end', async () => {
      const json = JSON.parse(body || '{}')
      const path = new URL(request.url, 'http://stub').pathname
      seen.push({ path, model: json.model ?? null, authorization: request.headers.authorization ?? null, effort: json.reasoning_effort ?? null, maxTokens: json.max_tokens ?? json.max_completion_tokens ?? null })
      if (path.startsWith('/busy/')) { response.writeHead(503, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: { message: 'busy' } })); return }
      if (path.startsWith('/slowbusy/')) { await sleep(400); if (response.destroyed) return; response.writeHead(503, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: { message: 'busy' } })); return }
      if (path.startsWith('/slow/')) { await sleep(1600); if (!response.destroyed) ok(response, json.model); return }
      if (path.startsWith('/bad/')) { ok(response, json.model, 'bad'); return }
      ok(response, json.model)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const paths = { stub: '/v1', busy: '/busy', slow: '/slow', bad: '/bad', slowbusy: '/slowbusy' }

  const { setProviderSource } = await import(pathToFileURL(root + 'server/methods/ai/connections.mjs').href)
  const { endpointRules } = await import(pathToFileURL(root + 'server/methods/ai/endpoint-policy.mjs').href)
  setProviderSource(() => Object.fromEntries(Object.entries(paths).map(([id, path]) => [id, { _id: id, preset: 'other', label: id, baseUrl: `${base}${path}`, protocol: 'openai-chat', auth: { style: 'bearer' }, toolChoice: 'auto', extraHeaders: {}, status: 'active' }])))

  const audits = []
  let chosen = null
  let second = null
  const asked = []
  // today's absorbed ceiling (metering/absorbed.mjs): capped from the start, or once this many failed attempts were absorbed
  let capped = false
  let capAfterAbsorbed = Infinity
  let absorbedCount = 0
  const Meteor = { isDevelopment: true, settings: { ai: { providerInfraRetries: 0 } }, users: { findOneAsync: async (id) => ({ _id: id }) }, userId: () => 'ana' }
  const stubs = {
    'meteor/meteor': { Meteor },
    'meteor/random': { Random: { id: () => `r${audits.length}${Math.random().toString(36).slice(2, 8)}` } },
    'imports/api/common/models': { AIAudit: { insertAsync: async (row) => { audits.push(row) } } },
    'server/metering/context': {
      aiRequestGate: () => null, currentAIAction: () => null,
      chargeProviderCall: async (entry) => { if (entry?.absorbed) absorbedCount += 1; return { stop: false } },
      absorbedCapReached: async () => capped || absorbedCount >= capAfterAbsorbed,
    },
    'server/methods/ai/ai-settings': { resolveRequestConnection: async ({ useDefault, useFallback }) => { asked.push(useFallback ? 'fallback' : useDefault ? 'default' : 'part'); return useFallback ? second : useDefault ? null : chosen } },
    'imports/api/common/utils': { default: { isJSON: (item) => { try { const parsed = JSON.parse(typeof item === 'string' ? item : JSON.stringify(item)); return Boolean(parsed) && typeof parsed === 'object' } catch { return false } } } },
  }
  globalThis.__aiGoldenStub = (key) => stubs[key] || {}
  const { default: req } = await import(pathToFileURL(root + TARGETS[0]).href)

  const rules = endpointRules({ hosted: false, level: 'server' })
  const route = (provider, model, apiKey, extra = {}) => ({
    ref: `server:${provider}`, scope: 'server', own: false, feature: 'shape', surface: 'shape', provider, modelId: `${provider}:${model}`, rules, label: `${model} from ${provider}`,
    connection: { name: provider, type: provider, baseUrl: `${base}${paths[provider]}`, model, apiKey, capabilities: { tools: true } }, ...extra,
  })
  const withFallback = (provider, model) => route(provider, model, KEY, { fallbackModelId: 'stub:gemini-3.5-flash' })
  const fallbackRoute = route('stub', 'gemini-3.5-flash', FALLBACK_KEY)
  const turnsDownBad = ({ message }) => (/"bad"/.test(message?.content || '') ? { code: 'notUsable', retryPrompt: 'Again.', rejected: { check: 'Not usable.', sample: 'bad, write to ana@club.org' } } : null)
  const pick = (row) => ({ connection: row.connection, attempt: row.attempt, model: row.model, status: row.status, routeRole: row.routeRole ?? null, ...(row.rejected && { rejected: row.rejected }) })
  const out = {}
  let racingNotices = 0
  const scenario = async (name, part, fallback, request = {}, cap = {}) => {
    racingNotices = 0
    capped = cap.capped === true
    capAfterAbsorbed = cap.after ?? Infinity
    absorbedCount = 0
    audits.length = 0
    seen.length = 0
    asked.length = 0
    chosen = part
    second = fallback
    const started = Date.now()
    const result = await req({ feature: 'shape', prompts: [{ role: 'user', content: 'draw a cat' }], ...request, ...(request.onFallback && { onFallback: () => { racingNotices += 1 } }) })
    const tookMs = Date.now() - started
    await sleep(1800) // a cancelled loser records its row once its request stops
    out[name] = { audits: audits.map(pick), seen: seen.map((s) => ({ path: s.path, authorization: s.authorization, effort: s.effort })), asked: [...asked], tookMs, racingNotices,
      absorbed: absorbedCount,
      result: { abort: Boolean(result.abort), model: result.model ?? null, fallbackFrom: result.fallbackFrom ?? null, abortMessage: result.abortMessage ?? null } }
  }
  await scenario('error', withFallback('busy', 'busy-model'), fallbackRoute)
  await scenario('invalid', withFallback('bad', 'bad-model'), fallbackRoute, { validateResponse: turnsDownBad, maxResponseValidationRetries: 0 })
  await scenario('deadlineNoBudget', withFallback('slow', 'slow-model'), fallbackRoute, { timeoutMs: 1000 })
  await scenario('deadlineWithBudget', withFallback('slow', 'slow-model'), fallbackRoute, { timeoutMs: 1000, deadline: Date.now() + 6000, fallbackMinMs: 2000 })
  await scenario('deadlineTooLittleLeft', withFallback('slow', 'slow-model'), fallbackRoute, { timeoutMs: 1000, deadline: Date.now() + 1500, fallbackMinMs: 2000 })
  await scenario('noFallbackUnavailable', withFallback('busy', 'busy-model'), null)
  await scenario('hedgePrimaryWins', withFallback('stub', 'muse-ember-1.0'), fallbackRoute, { hedgeAfterMs: 1000 })
  await scenario('hedgeFallbackWins', withFallback('slow', 'slow-model'), fallbackRoute, { hedgeAfterMs: 200 })
  await scenario('hedgeBothFail', withFallback('slowbusy', 'slowbusy-model'), route('busy', 'busy-2', FALLBACK_KEY), { hedgeAfterMs: 100 })
  await scenario('hedgeFirstFailsEarly', withFallback('busy', 'busy-model'), fallbackRoute, { hedgeAfterMs: 5000 })
  // a presentation plan's race (fallbackDeadline): the part's model stops at its own deadline (0.8 s), the fallback, slow
  // (1.6 s) and asked at its own effort, runs to the later one and answers; without the later deadline it could not
  const slowSecond = route('slow', 'gemini-4-neon', FALLBACK_KEY)
  slowSecond.connection.reasoningEffort = 'medium'
  await scenario('racingExtended', withFallback('slow', 'muse-ember-1.0'), slowSecond, { hedgeAfterMs: 200, deadline: Date.now() + 800, timeoutMs: 800, fallbackDeadline: Date.now() + 4000, onFallback: true })
  await scenario('racingNotExtended', withFallback('slow', 'muse-ember-1.0'), slowSecond, { hedgeAfterMs: 200, deadline: Date.now() + 800, timeoutMs: 800 })
  // today's absorbed ceiling: under it, a failed attempt is retried (each retry its own row) and goes to the default model
  const plain = route('busy', 'busy-model', KEY)
  await scenario('underCapRetries', plain, null, { infraRetries: 2 })
  // reached before the request: one attempt, no retry, no fallback, no hedge; the feature still answers when it can
  await scenario('cappedError', withFallback('busy', 'busy-model'), fallbackRoute, { infraRetries: 2 }, { capped: true })
  await scenario('cappedHedge', withFallback('slow', 'slow-model'), fallbackRoute, { hedgeAfterMs: 200 }, { capped: true })
  await scenario('cappedAnswers', withFallback('stub', 'muse-ember-1.0'), fallbackRoute, {}, { capped: true })
  // reached during the request (its first failed attempt): no retry and no default model after it
  await scenario('capMidRequest', plain, null, { infraRetries: 2 }, { after: 1 })
  server.close()
  return { ...out, keys: { KEY, FALLBACK_KEY } }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const appRoot = process.argv[2] || new URL('../web/app/', import.meta.url).pathname
  process.stdout.write(JSON.stringify(await run(appRoot), null, 2) + '\n')
}
