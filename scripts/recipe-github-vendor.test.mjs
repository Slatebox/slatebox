// The GitHub vendor for recipes: the webhook (signature over the raw body, each delivery once, the
// answer at once and the work after), the install callback (only an installation the person's own
// token sees is linked to them), the App's JWT and installation tokens, the REST client's gate and
// budget, the read-only session a recipe sees, the App credentials (sealed) and the manifest flow.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-vendor.test.mjs
import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync, randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import vm from 'node:vm'
import { githubSignature, verifyGithubSignature } from '../enterprise/server/recipes/vendors/github/verify.mjs'
import { githubRoutes, openState, signState, triggerOf } from '../enterprise/server/recipes/vendors/github/routes.mjs'
import { RETURN_WORDS } from '../enterprise/server/recipes/vendors/github/return-page.mjs'
import { appJwt, createInstallationTokens } from '../enterprise/server/recipes/vendors/github/app.mjs'
import { createGithubClient, createInstallationGate, GITHUB_LIMITS } from '../enterprise/server/recipes/vendors/github/client.mjs'
import { isRetryable } from '../enterprise/server/recipes/queue.mjs'
import { createGithubStores, memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor, READ_CALLS } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { appManifest } from '../enterprise/server/recipes/vendors/github/app-settings.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'

const SECRET = 'whsec_test_0123456789'
const NOW = Date.parse('2026-11-27T12:00:00Z')

// Recorded webhook payloads (GitHub's shapes, trimmed to the fields Slatebox reads).
const PUSH = {
  ref: 'refs/heads/main', before: 'a'.repeat(40), after: 'b'.repeat(40), deleted: false,
  repository: { full_name: 'acme/api', default_branch: 'main' }, installation: { id: 42 },
  commits: [{ id: 'b'.repeat(40), message: 'Add refunds', added: ['src/refunds.ts'], modified: ['src/index.ts'], removed: [] }],
  head_commit: { id: 'b'.repeat(40) },
}
const PULL = {
  action: 'synchronize', number: 482, repository: { full_name: 'acme/api', default_branch: 'main' }, installation: { id: 42 },
  pull_request: { number: 482, draft: false, merged: false, head: { sha: 'c'.repeat(40) }, base: { ref: 'main' }, labels: [{ name: 'backend' }] },
}

function request({ body, headers = {}, query } = {}) {
  const raw = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
  const req = Readable.from([raw])
  req.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
  req.query = query
  return req
}
function response() {
  const res = { statusCode: null, headers: {}, location: null }
  res.status = (code) => {
    res.statusCode = code
    return res
  }
  res.end = () => res
  res.json = (body) => {
    res.sent = body
    return res
  }
  res.send = res.json
  res.setHeader = (k, v) => {
    res.headers[k] = v
  }
  res.redirect = (code, location) => {
    res.statusCode = code
    res.location = location
    return res
  }
  return res
}
const signed = (body, { event = 'push', delivery = 'd-1', secret = SECRET } = {}) => {
  const text = JSON.stringify(body)
  return request({ body: text, headers: { 'X-GitHub-Event': event, 'X-GitHub-Delivery': delivery, 'X-Hub-Signature-256': githubSignature(secret, text) } })
}

// Who comes back from GitHub, and what they see there.
const visitor = (url) => {
  if (/\/user$/.test(`${url}`)) return new Response(JSON.stringify({ id: 501, login: 'ana-gh' }), { status: 200 })
  return /\/user\/installations\/\d+\/repositories/.test(`${url}`) ? new Response(JSON.stringify({ repositories: [{ full_name: 'acme/api' }] }), { status: 200 }) : null
}

function routesWorld(extra = {}) {
  const stores = createGithubStores({ installations: memoryCollection(), deliveries: memoryCollection() })
  const triggered = []
  const paused = []
  const jobs = []
  const routes = githubRoutes({ stores, secret: () => SECRET, stateSecret: () => SECRET, later: (fn) => jobs.push(fn), now: () => NOW, personFor: async (req) => req.headers['x-slatebox-login-token'] || null, ...extra })
  const hooks = { trigger: async (match, trigger) => triggered.push({ match, trigger }), pause: async (match, state) => paused.push({ match, state }) }
  const addressed = (method) => routes.find((r) => r.method === method && r.path === '/integrations/github/installed')
  // A browser that opens the address and does what the page it gets says, signed in as `as` (null: signed out).
  const comeBack = async (query, as) => {
    const page = response()
    await addressed('GET').handler(request({ body: '', query }), page)
    const send = page.sent && JSON.parse(page.sent.match(/var d=(\{.*?\}),el=/s)[1]).send
    if (!send) return page
    const res = response()
    await addressed('POST').handler({ headers: as ? { 'x-slatebox-login-token': as } : {}, body: send }, res)
    res.location = res.sent.location ?? null
    return res
  }
  const flush = async () => {
    while (jobs.length) await jobs.shift()()
  }
  return { stores, routes, triggered, paused, hooks, flush, comeBack, events: routes.find((r) => r.path === '/integrations/github/events'), installed: routes.find((r) => r.path === '/integrations/github/installed') }
}

test('the signature is HMAC-SHA256 over the exact bytes; anything else is refused', () => {
  const raw = Buffer.from(JSON.stringify(PUSH))
  assert.ok(verifyGithubSignature({ secret: SECRET, signature: githubSignature(SECRET, raw), raw }))
  assert.ok(!verifyGithubSignature({ secret: SECRET, signature: githubSignature('other-secret-123', raw), raw }))
  assert.ok(!verifyGithubSignature({ secret: SECRET, signature: githubSignature(SECRET, raw), raw: Buffer.from(`${raw} `) }))
  assert.ok(!verifyGithubSignature({ secret: SECRET, signature: 'sha1=abc', raw }))
  assert.ok(!verifyGithubSignature({ secret: '', signature: githubSignature('', raw), raw }), 'no secret, no delivery')
})

test('the webhook: 401 unsigned (and a body already parsed is unsigned), 202 at once, each delivery once, work after the answer', async () => {
  const w = routesWorld()
  const bad = response()
  await w.events.handler(signed(PUSH, { secret: 'wrong-secret-xyz' }), bad, w.hooks)
  assert.equal(bad.statusCode, 401)
  const parsed = request({ body: '', headers: { 'x-github-event': 'push', 'x-github-delivery': 'd-9', 'x-hub-signature-256': githubSignature(SECRET, JSON.stringify(PUSH)) } })
  parsed.body = PUSH
  const refused = response()
  await w.events.handler(parsed, refused, w.hooks)
  assert.equal(refused.statusCode, 401)

  const ok = response()
  await w.events.handler(signed(PUSH), ok, w.hooks)
  assert.equal(ok.statusCode, 202)
  assert.equal(w.triggered.length, 0, 'nothing runs before the answer')
  await w.flush()
  assert.deepEqual(w.triggered, [{
    match: { vendor: 'github', event: 'github.push', installationId: '42', repo: 'acme/api' },
    trigger: { kind: 'vendor', event: 'github.push', repo: 'acme/api', before: 'a'.repeat(40), after: 'b'.repeat(40), branch: 'main', commits: [{ sha: 'b'.repeat(40), message: 'Add refunds' }], paths: ['src/index.ts', 'src/refunds.ts'] },
  }])
  const again = response()
  await w.events.handler(signed(PUSH), again, w.hooks)
  await w.flush()
  assert.equal(again.statusCode, 202)
  assert.equal(w.triggered.length, 1, 'a redelivery is answered and dropped')
})

test('only default-branch pushes and the five pull request actions become triggers', () => {
  assert.equal(triggerOf('push', { ...PUSH, ref: 'refs/heads/feature' }), null)
  assert.equal(triggerOf('push', { ...PUSH, deleted: true }), null)
  assert.equal(triggerOf('push', { ...PUSH, ref: 'refs/tags/v1' }), null)
  assert.equal(triggerOf('pull_request', { ...PULL, action: 'labeled' }), null)
  assert.deepEqual(triggerOf('pull_request', PULL).trigger, { kind: 'vendor', event: 'github.pull_request', repo: 'acme/api', action: 'synchronize', number: 482, headSha: 'c'.repeat(40), baseRef: 'main', draft: false, merged: false, labels: ['backend'] })
  assert.equal(triggerOf('issues', PULL), null)
})

test('installation events keep the installation current; an uninstall or removed repository pauses its recipes', async () => {
  const w = routesWorld()
  const res = response()
  await w.events.handler(signed({ action: 'created', installation: { id: 42, account: { login: 'acme', type: 'Organization' }, repository_selection: 'selected' }, repositories: [{ full_name: 'acme/api' }, { full_name: 'acme/web' }] }, { event: 'installation', delivery: 'i-1' }), res, w.hooks)
  await w.flush()
  assert.deepEqual((await w.stores.installations.get('42')).repos, ['acme/api', 'acme/web'])
  await w.events.handler(signed({ action: 'removed', installation: { id: 42 }, repositories_added: [], repositories_removed: [{ full_name: 'acme/web' }] }, { event: 'installation_repositories', delivery: 'i-2' }), response(), w.hooks)
  await w.flush()
  assert.deepEqual((await w.stores.installations.get('42')).repos, ['acme/api'])
  assert.deepEqual(w.paused.at(-1), { match: { vendor: 'github', installationId: '42', repo: 'acme/web' }, state: 'blocked_access' })
  await w.events.handler(signed({ action: 'deleted', installation: { id: 42 } }, { event: 'installation', delivery: 'i-3' }), response(), w.hooks)
  await w.flush()
  assert.equal(await w.stores.installations.get('42'), null)
  assert.deepEqual(w.paused.at(-1), { match: { vendor: 'github', installationId: '42' }, state: 'needs_sign_in' })
})

test('from All repositories to Only select repositories: the installation holds just the picked ones, and recipes on the others pause', async () => {
  // GitHub's delivery for that change (2026-11-30, Slatebox org): action "added", only the picked
  // repositories, nothing in repositories_removed.
  const w = routesWorld({ installationInfo: async () => ({ account: 'acme', accountType: 'Organization', suspended: false, allRepos: false, repos: ['acme/api', 'acme/web'] }) })
  await w.events.handler(signed({ action: 'created', installation: { id: 42, account: { login: 'acme', type: 'Organization' }, repository_selection: 'all' }, repositories: [{ full_name: 'acme/api' }, { full_name: 'acme/web' }, { full_name: 'acme/billing' }] }, { event: 'installation', delivery: 's-1' }), response(), w.hooks)
  await w.flush()
  assert.equal((await w.stores.installations.get('42')).allRepos, true)
  await w.events.handler(signed({ action: 'added', installation: { id: 42 }, repository_selection: 'selected', repositories_added: [{ full_name: 'acme/api' }, { full_name: 'acme/web' }], repositories_removed: [] }, { event: 'installation_repositories', delivery: 's-2' }), response(), w.hooks)
  await w.flush()
  const doc = await w.stores.installations.get('42')
  assert.equal(doc.allRepos, false)
  assert.deepEqual(doc.repos, ['acme/api', 'acme/web'])
  assert.deepEqual(w.paused, [{ match: { vendor: 'github', installationId: '42', repo: 'acme/billing' }, state: 'blocked_access' }])
  // And back to All repositories: every repository again.
  await w.events.handler(signed({ action: 'added', installation: { id: 42 }, repository_selection: 'all', repositories_added: [{ full_name: 'acme/billing' }], repositories_removed: [] }, { event: 'installation_repositories', delivery: 's-3' }), response(), w.hooks)
  await w.flush()
  assert.equal((await w.stores.installations.get('42')).allRepos, true)
})

test('the install callback links an installation only when the person\'s own GitHub token sees it', async () => {
  const github = createFakeGithub()
  const seen = []
  const fetch = async (url, init) => {
    if (visitor(url)) return visitor(url)
    if (`${url}`.includes('/user/installations')) {
      seen.push(init.headers.authorization)
      return new Response(JSON.stringify({ installations: [{ id: 42, account: { login: 'acme' } }] }), { status: 200 })
    }
    return github.fetch(url, init)
  }
  const w = routesWorld({ fetch, apiBase: 'https://api.github.com', oauth: { exchange: async (code) => `ghu_${code}` }, installationInfo: async () => ({ account: 'acme', accountType: 'Organization', repos: ['acme/api'] }) })
  const state = signState(SECRET, { userId: 'ana', projectId: 'p1', at: NOW - 60000 })
  const res = await w.comeBack({ installation_id: '42', setup_action: 'install', state, code: 'abc' }, 'ana')
  assert.equal(res.statusCode, 200)
  assert.equal(res.location, '/projects/p1?github=installed')
  assert.deepEqual(seen, ['Bearer ghu_abc'])
  assert.ok(await w.stores.installations.userCanSee('ana', '42'))
  // Someone else's installation id, with the person's own state: refused, not linked.
  const other = await w.comeBack({ installation_id: '99', state, code: 'abd' }, 'ana')
  assert.equal(other.location, '/projects/p1?github=refused')
  assert.ok(!(await w.stores.installations.userCanSee('ana', '99')))
  // A forged or expired state: a page that says so. No code: refused.
  for (const query of [{ installation_id: '42', state: `${state}x`, code: 'abe' }, { installation_id: '42', state: signState(SECRET, { userId: 'ana', at: NOW - 3600000 }), code: 'abe' }]) {
    const r = await w.comeBack(query, 'ana')
    assert.equal(r.statusCode, 400)
    assert.equal(r.location, null)
    assert.match(r.sent, /This link no longer works/)
  }
  assert.match((await w.comeBack({ installation_id: '42', state }, 'ana')).location, /github=refused$/)
  assert.deepEqual(seen, ['Bearer ghu_abc', 'Bearer ghu_abd'], 'none of them asked GitHub')
  assert.equal(openState('another-secret', state, NOW), null)
})

test('a return from GitHub\'s own settings (no Slatebox state) says "updated" and reads the repositories again; a new unsigned install is still refused', async () => {
  let repos = ['acme/api']
  const asked = []
  const w = routesWorld({
    oauth: { exchange: async () => { throw new Error('no code is exchanged on a settings return') } },
    installationInfo: async (id) => { asked.push(id); return { account: 'acme', accountType: 'Organization', allRepos: false, repos } },
  })
  await w.stores.installations.upsert('42', { account: 'acme', repos: ['acme/api'] })
  await w.stores.installations.linkUser('42', 'ana')
  repos = ['acme/api', 'acme/web']

  // setup_action=update on a linked installation: neutral, refreshed, nobody new linked.
  const upd = response()
  await w.installed.handler(request({ body: '', query: { installation_id: '42', setup_action: 'update' } }), upd)
  assert.equal(upd.statusCode, 302)
  assert.equal(upd.location, '/projects?github=updated')
  assert.deepEqual((await w.stores.installations.get('42')).repos, ['acme/api', 'acme/web'])
  assert.deepEqual((await w.stores.installations.get('42')).users, ['ana'])

  // A linked installation sent back with setup_action=install (GitHub's settings can say so too): neutral.
  repos = ['acme/api']
  const linked = response()
  await w.installed.handler(request({ body: '', query: { installation_id: '42', setup_action: 'install', code: 'abc' } }), linked)
  assert.equal(linked.location, '/projects?github=updated')
  assert.deepEqual((await w.stores.installations.get('42')).repos, ['acme/api'])
  assert.deepEqual(asked, ['42', '42'])

  // An update for an installation Slatebox never saw: neutral words, but nothing is stored.
  const unknownUpdate = response()
  await w.installed.handler(request({ body: '', query: { installation_id: '77', setup_action: 'update' } }), unknownUpdate)
  assert.equal(unknownUpdate.location, '/projects?github=updated')
  assert.equal(await w.stores.installations.get('77'), null)
  assert.deepEqual(asked, ['42', '42'], 'an unknown installation is not read')

  // A new installation with no signed state: refused, not stored, not linked.
  for (const query of [{ installation_id: '99', setup_action: 'install', code: 'abc' }, { installation_id: '99' }, { setup_action: 'update' }, { installation_id: 'x1', setup_action: 'update' }]) {
    const r = response()
    await w.installed.handler(request({ body: '', query }), r)
    assert.equal(r.location, '/projects?github=refused', JSON.stringify(query))
  }
  assert.equal(await w.stores.installations.get('99'), null)

  // A refresh that fails still lands on the neutral words (the webhook keeps the list current too).
  const failing = routesWorld({ installationInfo: async () => { throw Object.assign(new Error('down'), { status: 502 }) } })
  await failing.stores.installations.linkUser('42', 'ana')
  const down = response()
  await failing.installed.handler(request({ body: '', query: { installation_id: '42', setup_action: 'update' } }), down)
  assert.equal(down.location, '/projects?github=updated')
})

test('a signed return with setup_action=update links as before and says "updated"', async () => {
  const fetch = async (url) => {
    if (visitor(url)) return visitor(url)
    if (`${url}`.includes('/user/installations')) return new Response(JSON.stringify({ installations: [{ id: 42 }] }), { status: 200 })
    throw new Error(`unexpected ${url}`)
  }
  const w = routesWorld({ fetch, apiBase: 'https://api.github.com', oauth: { exchange: async (code) => `ghu_${code}` }, installationInfo: async () => ({ account: 'acme', accountType: 'Organization', repos: ['acme/api'] }) })
  const state = signState(SECRET, { userId: 'ana', projectId: 'p1', at: NOW - 60000 })
  const res = await w.comeBack({ installation_id: '42', setup_action: 'update', state, code: 'abc' }, 'ana')
  assert.equal(res.location, '/projects/p1?github=updated')
  assert.ok(await w.stores.installations.userCanSee('ana', '42'))
})

test('begun in the recipe install wizard: the state names the install, and GitHub sends its person back to the wizard (only theirs)', async () => {
  const fetch = async (url) => visitor(url) || (`${url}`.includes('/user/installations') ? new Response(JSON.stringify({ installations: [{ id: 42, account: { login: 'acme' } }] }), { status: 200 }) : new Response('{}', { status: 404 }))
  const INSTALL = 'A'.repeat(22)
  const asked = []
  // install.mjs backFor: the wizard's address for that install when it is that person's, else null
  const wizardBack = async (state) => { asked.push(state); return state.installId === INSTALL && state.userId === 'ana' ? `/recipes/install/github-architecture?i=${INSTALL}` : null }
  const w = routesWorld({ fetch, apiBase: 'https://api.github.com', oauth: { exchange: async (code) => `ghu_${code}` }, installationInfo: async () => ({ account: 'acme', repos: ['acme/api'] }), wizardBack })
  const mine = signState(SECRET, { userId: 'ana', installId: INSTALL, at: NOW - 60000 })
  const res = await w.comeBack({ installation_id: '42', setup_action: 'install', state: mine, code: 'abc' }, 'ana')
  assert.equal(res.location, `/recipes/install/github-architecture?i=${INSTALL}&github=installed`)
  assert.deepEqual(asked.at(-1), { installId: INSTALL, userId: 'ana' })
  // the same install named by someone else's state: not theirs, so /projects
  const theirs = await w.comeBack({ installation_id: '42', state: signState(SECRET, { userId: 'bo', installId: INSTALL, at: NOW - 60000 }), code: 'abd' }, 'bo')
  assert.equal(theirs.location, '/projects?github=installed')
  // a tampered or expired state is refused, and never asks about an install
  asked.length = 0
  for (const state of [`${mine}x`, signState(SECRET, { userId: 'ana', installId: INSTALL, at: NOW - 3600000 })]) {
    const r = await w.comeBack({ installation_id: '42', state, code: 'abe' }, 'ana')
    assert.equal(r.statusCode, 400)
    assert.equal(r.location, null)
  }
  assert.deepEqual(asked, [])
  // an organization member asked its owners to approve: back to the wizard, waiting
  const requested = response()
  await w.installed.handler(request({ body: '', query: { setup_action: 'request', state: mine } }), requested)
  assert.equal(requested.location, `/recipes/install/github-architecture?i=${INSTALL}&github=requested`)
  // a wizard answer that is not the wizard's own shape is never followed
  const odd = routesWorld({ fetch, apiBase: 'https://api.github.com', oauth: { exchange: async (code) => `ghu_${code}` }, installationInfo: async () => ({ account: 'acme', repos: [] }), wizardBack: async () => 'https://evil.example/x' })
  const r = await odd.comeBack({ installation_id: '42', state: mine, code: 'abc' }, 'ana')
  assert.equal(r.location, '/projects?github=installed')
})

test('the App JWT is RS256, issued a minute back, nine minutes long; installation tokens are cached until five minutes before expiry', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' })
  const jwt = appJwt({ appId: 123, privateKey: pem, now: NOW })
  const [head, body, sig] = jwt.split('.')
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { alg: 'RS256', typ: 'JWT' })
  const claims = JSON.parse(Buffer.from(body, 'base64url'))
  assert.deepEqual(claims, { iat: NOW / 1000 - 60, exp: NOW / 1000 + 540, iss: '123' })
  assert.ok(createVerify('RSA-SHA256').update(`${head}.${body}`).verify(publicKey, Buffer.from(sig, 'base64url')))
  const github = createFakeGithub({ now: () => NOW })
  let at = NOW
  const tokens = createInstallationTokens({ fetch: github.fetch, credentials: async () => ({ appId: 123, privateKey: pem }), now: () => at })
  const one = await tokens.token(42)
  assert.equal(await tokens.token(42), one)
  at = NOW + 54 * 60000
  assert.equal(await tokens.token(42), one)
  at = NOW + 56 * 60000
  assert.notEqual(await tokens.token(42), one)
  assert.equal(github.calls.filter((c) => c.path.endsWith('/access_tokens')).length, 2)
  assert.ok(github.calls.every((c) => c.auth.startsWith('Bearer ey')), 'the App\'s JWT, never a token, asks for tokens')
})

test('the client: the installation gate, GitHub\'s own remaining count, a token refreshed once on 401, and the run budget', async () => {
  const gate = createInstallationGate({ now: () => NOW, limit: 105, reserve: 100 })
  const github = createFakeGithub()
  github.addRepo('acme/api', { files: { 'a.ts': '' } })
  const client = createGithubClient({ fetch: github.fetch, installationId: '42', token: async () => 't', gate })
  for (let k = 0; k < 2; k += 1) await client.repo('acme/api')
  await assert.rejects(client.head('acme/api').then(() => client.repo('acme/api')).then(() => client.repo('acme/api')).then(() => client.repo('acme/api')), (e) => e.code === 'rate_limited' && e.retryable === true)
  // GitHub says none are left.
  const empty = async () => new Response('{"message":"API rate limit exceeded"}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW / 1000 + 600) } })
  await assert.rejects(createGithubClient({ fetch: empty, installationId: '1', token: async () => 't' }).repo('acme/api'), (e) => e.code === 'rate_limited' && e.status === 429)
  // A 401 refreshes the token once.
  let calls = 0
  const flaky = async (url, init) => (calls++ === 0 ? new Response('{}', { status: 401 }) : github.fetch(url, init))
  let refreshed = 0
  const c2 = createGithubClient({ fetch: flaky, installationId: '1', token: async () => 'old', refresh: async () => `new${(refreshed += 1)}` })
  assert.equal((await c2.repo('acme/api')).full_name, 'acme/api')
  assert.equal(refreshed, 1)
  // The run's budget.
  let left = 1
  const c3 = createGithubClient({ fetch: github.fetch, installationId: '1', token: async () => 't', budget: { spend: () => left-- > 0 } })
  await c3.repo('acme/api')
  await assert.rejects(c3.repo('acme/api'), (e) => e.code === 'budget')
  await assert.rejects(client.repo('not a repo'), (e) => e.code === 'invalid_repo')
})

test('the client: a body read that times out is a retryable GitHub error (not a raw TimeoutError), the tarball gets its own longer limit, a stopped run is 499', async () => {
  const timedOut = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError')
  // The headers arrive; the body never finishes (a slow ~20 MB tarball).
  const slowBody = async () => ({
    status: 200, ok: true, headers: new Headers(),
    arrayBuffer: async () => { throw timedOut() },
    json: async () => { throw timedOut() },
  })
  const client = createGithubClient({ fetch: slowBody, installationId: '1', token: async () => 't' })
  for (const attempt of [() => client.tarball('acme/api', 'main'), () => client.repo('acme/api')]) {
    const error = await attempt().then(() => null, (e) => e)
    assert.equal(error?.name, 'GithubError', 'never the raw DOMException')
    assert.equal(error.status, 503)
    assert.equal(error.code, 'timeout')
    assert.equal(error.retryable, true)
    assert.equal(isRetryable(error), true, 'the queue retries it instead of counting it toward the pause')
  }
  // The raw DOMException is what used to leak, and the queue would not retry it.
  assert.equal(isRetryable(timedOut()), false)
  // A connection dropped mid-body is a retryable network error.
  const dropped = async () => ({ status: 200, ok: true, headers: new Headers(), json: async () => { throw new TypeError('terminated') } })
  await assert.rejects(createGithubClient({ fetch: dropped, installationId: '1', token: async () => 't' }).repo('acme/api'),
    (e) => e.name === 'GithubError' && e.status === 503 && e.code === 'network' && e.retryable === true && isRetryable(e))

  // The tarball's own limit: 120 s, every other call 20 s.
  const github = createFakeGithub()
  github.addRepo('acme/api', { files: { 'a.ts': 'export const a = 1\n' } })
  const asked = []
  const realTimeout = AbortSignal.timeout
  AbortSignal.timeout = (ms) => { asked.push(ms); return realTimeout.call(AbortSignal, ms) }
  try {
    const c = createGithubClient({ fetch: github.fetch, installationId: '1', token: async () => 't' })
    await c.repo('acme/api')
    await c.tarball('acme/api', 'main')
  } finally {
    AbortSignal.timeout = realTimeout
  }
  assert.equal(GITHUB_LIMITS.timeoutMs, 20000)
  assert.equal(GITHUB_LIMITS.tarballTimeoutMs, 120000)
  assert.deepEqual(asked, [GITHUB_LIMITS.timeoutMs, GITHUB_LIMITS.tarballTimeoutMs])

  // The run stopped while the body was downloading: 499, not retried.
  const run = new AbortController()
  const stopping = async () => ({
    status: 200, ok: true, headers: new Headers(),
    arrayBuffer: async () => { run.abort(); throw new DOMException('This operation was aborted', 'AbortError') },
  })
  await assert.rejects(createGithubClient({ fetch: stopping, installationId: '1', token: async () => 't', signal: run.signal }).tarball('acme/api', 'main'),
    (e) => e.name === 'GithubError' && e.status === 499 && e.code === 'aborted' && e.retryable === false)
  // ...and stopped before the request: still 499.
  const stopped = new AbortController()
  stopped.abort()
  const refuses = async (url, init) => { init.signal.throwIfAborted(); return github.fetch(url, init) }
  await assert.rejects(createGithubClient({ fetch: refuses, installationId: '1', token: async () => 't', signal: stopped.signal }).repo('acme/api'),
    (e) => e.status === 499 && e.code === 'aborted')
})

function vendorWorld({ master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }) } = {}) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub()
  github.addRepo('acme/api', { files: { 'a.ts': '' } })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test_secret', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: SECRET }
  const vendor = createVendor({ collections, master, settings: () => settings, fetch: github.fetch, now: () => NOW, origin: () => 'https://slate.example.com' })
  vendorWorld.lastCollections = collections
  return { vendor, github, collections }
}

test('the client: an archive taken piece by piece counts only the time it waits for GitHub', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const client = createGithubClient({
    installationId: '1', token: async () => 't',
    fetch: async (_url, { signal }) => ({
      ok: true, status: 200, headers: new Headers(),
      body: (async function* () {
        yield new Uint8Array([1])
        yield new Uint8Array([2])
        await new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)) })
      })(),
    }),
  })
  const pieces = (await client.archive('acme/api', 'main'))[Symbol.asyncIterator]()
  for (const n of [1, 2]) {
    assert.equal((await pieces.next()).value[0], n)
    t.mock.timers.tick(GITHUB_LIMITS.tarballTimeoutMs * 2) // the piece is being used
  }
  const last = pieces.next()
  await new Promise((resolve) => { setImmediate(resolve) })
  t.mock.timers.tick(GITHUB_LIMITS.tarballTimeoutMs)
  await assert.rejects(last, { code: 'timeout', status: 503, retryable: true })
})

test('a recipe\'s session reads only, on an installation its owner was shown to see, with every repository still in it', async () => {
  const { vendor, github } = vendorWorld()
  const instance = { ownerId: 'ana', match: { github: { installationId: '42', repos: ['acme/api'] } } }
  await assert.rejects(vendor.session(instance), (e) => e.name === 'SignInNeeded')
  await vendor.stores.installations.upsert('42', { repos: ['acme/api'], suspended: false })
  await assert.rejects(vendor.session(instance), (e) => e.name === 'SignInNeeded', 'not linked to Ana')
  await vendor.stores.installations.linkUser('42', 'ana', { id: '501', login: 'ana-gh', repos: ['acme/api'] })
  github.people.set('ana-gh', { id: 501, login: 'ana-gh', repos: ['acme/api'] })
  const session = await vendor.session(instance)
  assert.deepEqual(Object.keys(session).filter((k) => typeof session[k] === 'function').sort(), [...READ_CALLS].sort())
  for (const write of ['createComment', 'updateComment', 'createPull', 'updateRef', 'createRef', 'createCheckRun', 'createTree', 'createCommit', 'call']) assert.equal(session[write], undefined, write)
  assert.equal((await session.repo('acme/api')).default_branch, 'main')
  assert.ok(github.calls.at(-1).auth.startsWith('Bearer ghs_test_42'), 'an installation token')
  await vendor.stores.installations.setRepos('42', { removed: ['acme/api'] })
  await assert.rejects(vendor.session(instance), (e) => e.name === 'AccessLost')
  assert.deepEqual(vendor.matchInstances({ installationId: 42, repo: 'acme/api' }), { 'match.github.installationId': '42', 'match.github.repos': 'acme/api' })
  assert.equal(vendor.checkHardLimits({ kind: 'github.pull_request', target: { repo: 'acme/api', branch: 'main' }, body: { files: [{ path: 'x.mmd', content: '' }] } }), 'refused')
  assert.match(await vendor.installUrl('ana', 'p1'), /^https:\/\/github\.com\/apps\/slatebox\/installations\/new\?state=/)
})

test('App credentials entered in Admin are sealed and never shown; the manifest flow is single use', async () => {
  const { vendor, github } = vendorWorld()
  const s = vendor.appSettings
  const before = await s.view()
  assert.equal(before.ready, true)
  assert.equal(before.source, 'settings')
  assert.ok(!JSON.stringify(before).includes('cs_test_secret') && !JSON.stringify(before).includes('PRIVATE KEY'))
  await assert.rejects(s.set({ actor: { userId: 'admin' }, values: { privateKey: 'not a key' } }), (e) => e.code === 'invalid_request')
  const after = await s.set({ actor: { userId: 'admin' }, values: { clientSecret: 'cs_new_secret' } })
  const doc = [...vendorWorld.lastCollections.appSettings.docs.values()][0]
  assert.ok(doc.clientSecret && !JSON.stringify(doc).includes('cs_new_secret'), 'stored sealed')
  assert.equal(after.source, 'admin')
  assert.match(after.fingerprints.clientSecret, /^sha256:/)
  assert.equal((await s.credentials()).clientSecret, 'cs_new_secret')
  const manifest = appManifest('https://slate.example.com')
  assert.deepEqual(manifest.default_permissions, { metadata: 'read', contents: 'write', pull_requests: 'write', checks: 'write' })
  assert.equal(manifest.hook_attributes.url, 'https://slate.example.com/integrations/github/events')
  assert.equal(manifest.request_oauth_on_install, true)
  const form = await s.manifestFor({ actor: { userId: 'admin' } })
  assert.match(form.action, /^https:\/\/github\.com\/settings\/apps\/new\?state=/)
  const conversions = async (url, init) => (`${url}`.includes('/app-manifests/') ? new Response(JSON.stringify({ id: 777, slug: 'acme-slatebox', client_id: 'Iv1.new', client_secret: 'cs_made', pem: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' }), webhook_secret: 'whsec_made_123' }), { status: 201 }) : github.fetch(url, init))
  const v2 = createVendor({ collections: vendorWorld().collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => ({}), fetch: conversions, now: () => NOW, origin: () => 'https://slate.example.com' })
  const f2 = await v2.appSettings.manifestFor({ actor: { userId: 'admin' } })
  const made = await v2.appSettings.finishManifest({ code: 'code123', state: f2.state })
  assert.equal(made.appId, '777')
  assert.equal(made.ready, true)
  await assert.rejects(v2.appSettings.finishManifest({ code: 'code123', state: f2.state }), (e) => e.code === 'invalid_request', 'the state is single use')
})

test('the GitHub App actions: one registry with the recipes scope, every write says what the log keeps, admins only', async () => {
  const { githubAppActions } = await import('../enterprise/server/recipes/vendors/github/actions.mjs')
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const { API_TOKEN_SCOPES, ENTERPRISE_ONLY_SCOPES } = await import('../web/app/server/api-token-core.mjs')
  const { vendor } = vendorWorld()
  const list = githubAppActions(() => vendor)
  // recipes:read is the runtime's scope (design B.13), one of the scopes only enterprise actions check.
  assert.ok(API_TOKEN_SCOPES.includes('recipes:read') && ENTERPRISE_ONLY_SCOPES.includes('recipes:read'))
  assert.throws(() => createAppRegistry({ extraActions: list, scopes: API_TOKEN_SCOPES.filter((s) => s !== 'recipes:read') }), /unknown scope recipes:read/)
  const registry = createAppRegistry({ extraActions: list })
  const ours = registry.list().filter((a) => a.id.includes('githubApp') || a.id.startsWith('recipes.github'))
  assert.deepEqual(ours.map((a) => a.id).sort(), ['connectors.githubApp.clear', 'connectors.githubApp.get', 'connectors.githubApp.manifest', 'connectors.githubApp.set', 'recipes.github.installations'])
  for (const a of ours.filter((x) => x.kind === 'write')) {
    assert.ok(a.audit, a.id)
    assert.deepEqual(a.principals, ['person'], `${a.id}: never a token`)
  }
  const get = list.find((a) => a.id === 'connectors.githubApp.get')
  await assert.rejects(get.handler({ kind: 'person', userId: 'ana' }, {}, { deps: { aiControlAdmin: async () => false } }), (e) => e.status === 403)
  const view = await get.handler({ kind: 'person', userId: 'root' }, {}, { deps: { aiControlAdmin: async () => true } })
  assert.equal(view.body.ready, true)
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: ['acme/web', 'acme/api'] })
  await vendor.stores.installations.linkUser('42', 'ana', { id: '501', login: 'ana-gh', repos: ['acme/web', 'acme/api'] })
  const mine = await list.find((a) => a.id === 'recipes.github.installations').handler({ kind: 'person', userId: 'ana' }, { projectId: 'p1' })
  assert.deepEqual(mine.body.installations, [{ installationId: '42', account: 'acme', repos: ['acme/api', 'acme/web'], allRepos: false }])
  assert.match(mine.body.installUrl, /installations\/new\?state=/)
  const nobody = await list.find((a) => a.id === 'recipes.github.installations').handler({ kind: 'person', userId: 'bo' }, {})
  assert.deepEqual(nobody.body.installations, [])
})

// ---------- Sync to GitHub (2026-12-06): github.commit, a merged pull request's branch, the error codes ----------
import { checkHardLimits as syncLimits, performWrite as syncPerform, syncErrorCode } from '../enterprise/server/recipes/vendors/github/perform.mjs'

const SYNC_REPO = 'acme/web'
function syncWorld() {
  const github = createFakeGithub()
  github.addRepo(SYNC_REPO, { files: { 'README.md': '# web\n', 'docs/people.md': 'a person keeps this\n' } })
  const client = createGithubClient({ fetch: github.fetch, installationId: '42', token: async () => 't' })
  return { github, client, repo: () => github.repos.get(SYNC_REPO) }
}
const commitWrite = (branch, files, extra = {}) => ({ kind: 'github.commit', target: { repo: SYNC_REPO, branch: `refs/heads/${branch}`, ...extra }, body: { files, message: 'Update files kept by Slatebox', trailer: 'Slatebox-Recipe-Run: r1', sync: true } })
const kept = (text) => `<!-- Kept by Slatebox from the slate "Plan". -->\n\n${text}\n`
const commitGrant = (branch, extra = {}) => ({ scope: { repos: [SYNC_REPO], branch, paths: ['docs/roadmap/**'], ...extra } })

test('github.commit hard limits: the exact branch, paths in the grant, never a hidden folder or a file at the top, no force', () => {
  const files = [{ path: 'docs/roadmap/plan.md', content: kept('x') }]
  assert.equal(syncLimits(commitWrite('docs-site', files), commitGrant('docs-site')), null)
  assert.equal(syncLimits(commitWrite('docs-site-2', files), commitGrant('docs-site'))?.reason, 'branch_outside_grant', 'exactly the branch, never a prefix')
  assert.equal(syncLimits(commitWrite('docs', files), commitGrant('docs-site'))?.reason, 'branch_outside_grant')
  assert.equal(syncLimits(commitWrite('docs-site', [{ path: 'docs/other/x.md', content: 'x' }]), commitGrant('docs-site'))?.reason, 'path_outside_grant')
  assert.equal(syncLimits(commitWrite('docs-site', [{ path: '.github/workflows/x.yml', content: 'x' }]))?.reason, 'reserved_path')
  assert.equal(syncLimits(commitWrite('docs-site', [{ path: 'README.md', content: 'x' }]))?.reason, 'reserved_path', 'never a file at the top of the repository')
  assert.equal(syncLimits(commitWrite('docs-site', [{ path: '../x/y.md', content: 'x' }]))?.reason, 'bad_files')
  assert.equal(syncLimits({ ...commitWrite('docs-site', files), body: { files, force: true } })?.reason, 'merge_or_delete')
  assert.equal(syncLimits(commitWrite('a..b', files))?.reason, 'bad_branch')
  assert.equal(syncLimits(commitWrite('docs-site', Array.from({ length: 41 }, (_, k) => ({ path: `docs/roadmap/${k}.md`, content: 'x' }))))?.reason, 'bad_files', 'at most 40 files a commit')
})

test('github.commit: makes the branch from the default head, commits only what changed, never a file a person keeps', async () => {
  const w = syncWorld()
  const files = [{ path: 'docs/roadmap/plan.md', content: kept('one') }, { path: 'docs/roadmap/manifest.json', content: '{\n  "keptBy": "Kept by Slatebox"\n}\n' }]
  const done = await syncPerform(w.client, commitWrite('docs-site', files), { grant: commitGrant('docs-site') })
  assert.deepEqual(done.files.sort(), ['docs/roadmap/manifest.json', 'docs/roadmap/plan.md'])
  const repo = w.repo()
  const head = repo.commits.get(repo.branches.get('docs-site'))
  assert.equal(head.parents[0], repo.branches.get('main'), 'made from the default head')
  assert.match(head.message, /Slatebox-Recipe-Run: r1/)
  assert.equal(repo.pulls.size, 0, 'no pull request')
  assert.equal((await syncPerform(w.client, commitWrite('docs-site', files), { grant: commitGrant('docs-site') })).unchanged, true, 'the same files: no commit')
  // a person's commit on that branch is expected (no hold); Slatebox writes over only its own files
  w.github.commit(SYNC_REPO, { branch: 'docs-site', changes: { 'docs/roadmap/notes.md': 'mine\n' }, message: 'A person' })
  const next = await syncPerform(w.client, commitWrite('docs-site', [{ path: 'docs/roadmap/plan.md', content: kept('two') }]), { grant: commitGrant('docs-site') })
  assert.deepEqual(next.files, ['docs/roadmap/plan.md'])
  assert.equal(repo.commits.get(repo.commits.get(repo.branches.get('docs-site')).parents[0]).message, 'A person', 'on top of the person\'s commit, fast-forward')
  const theirs = await syncPerform(w.client, commitWrite('docs-site', [{ path: 'docs/roadmap/notes.md', content: kept('ours') }]), { grant: commitGrant('docs-site') })
  assert.equal(theirs.refused, 'not_ours', 'onlyOurs, always')
})

test('github.commit to the default branch: only with defaultBranch in the grant; a protected branch never', async () => {
  const w = syncWorld()
  const files = [{ path: 'docs/roadmap/plan.md', content: kept('one') }]
  assert.equal((await syncPerform(w.client, commitWrite('main', files), { grant: commitGrant('main') })).refused, 'default_branch')
  assert.equal((await syncPerform(w.client, commitWrite('main', files), { grant: commitGrant('main', { defaultBranch: true }) })).refused, 'protected_branch', 'main is protected here')
  w.repo().protected.delete('main')
  const done = await syncPerform(w.client, commitWrite('main', files), { grant: commitGrant('main', { defaultBranch: true }) })
  assert.deepEqual(done.files, ['docs/roadmap/plan.md'])
  assert.equal(w.repo().commits.get(w.repo().branches.get('main')).files.get('docs/roadmap/plan.md'), kept('one'))
})

test('github.commit: a branch that moved is tried once more against its new head, then refused (branch_moved); never forced', async () => {
  const w = syncWorld()
  const files = [{ path: 'docs/roadmap/plan.md', content: kept('one') }]
  await syncPerform(w.client, commitWrite('docs-site', files), { grant: commitGrant('docs-site') })
  let moves = 1
  const racing = { ...w.client, updateRef: async (repo, branch, sha) => {
    if (moves-- > 0) w.github.commit(SYNC_REPO, { branch: 'docs-site', changes: { 'docs/roadmap/other.md': kept(`race ${moves}`) }, message: 'Someone else' })
    return w.client.updateRef(repo, branch, sha)
  } }
  const retried = await syncPerform(racing, commitWrite('docs-site', [{ path: 'docs/roadmap/plan.md', content: kept('two') }]), { grant: commitGrant('docs-site') })
  assert.deepEqual(retried.files, ['docs/roadmap/plan.md'], 'once more against the new head')
  const always = { ...w.client, updateRef: async (repo, branch, sha) => {
    w.github.commit(SYNC_REPO, { branch: 'docs-site', changes: { 'docs/roadmap/other.md': kept(String(Math.random())) }, message: 'Someone else' })
    return w.client.updateRef(repo, branch, sha)
  } }
  const moved = await syncPerform(always, commitWrite('docs-site', [{ path: 'docs/roadmap/plan.md', content: kept('three') }]), { grant: commitGrant('docs-site') })
  assert.equal(moved.refused, 'branch_moved')
  assert.ok(!w.github.calls?.some?.((c) => c.body?.force), 'never forced')
})

test('a merged pull request\'s branch moves forward to the default head before the next commit (never back)', async () => {
  const w = syncWorld()
  const pr = (content) => ({ kind: 'github.pull_request', target: { repo: SYNC_REPO, branch: 'refs/heads/slatebox/roadmap' }, body: { files: [{ path: 'docs/roadmap/plan.md', content }], title: 'Update files kept by Slatebox', message: 'Update', body: '', trailer: 'Slatebox-Recipe-Run: r1', sync: true } })
  const grant = { scope: { repos: [SYNC_REPO], branchPrefix: 'slatebox/roadmap', paths: ['docs/roadmap/**'] } }
  const first = await syncPerform(w.client, pr(kept('one')), { grant })
  assert.equal(first.opened, true)
  const repo = w.repo()
  // merged as a fast-forward, then main moves on
  repo.branches.set('main', repo.branches.get('slatebox/roadmap'))
  w.github.closePull(SYNC_REPO, Number(first.ref), { merged: true })
  const mainHead = w.github.commit(SYNC_REPO, { changes: { 'src/app.js': 'x\n' }, message: 'Later work' })
  const second = await syncPerform(w.client, pr(kept('two')), { grant })
  assert.equal(second.opened, true, 'a new pull request for new changes')
  assert.equal(repo.commits.get(repo.branches.get('slatebox/roadmap')).parents[0], mainHead, 'the branch moved forward to main first')
  // a branch with commits of its own is never moved back
  w.github.commit(SYNC_REPO, { branch: 'slatebox/roadmap', changes: { 'docs/roadmap/x.md': kept('x') }, message: 'More' })
  w.github.closePull(SYNC_REPO, Number(second.ref))
  const own = repo.branches.get('slatebox/roadmap')
  await syncPerform(w.client, pr(kept('three')), { grant })
  assert.equal(repo.commits.get(repo.branches.get('slatebox/roadmap')).parents[0], own)
})

test('GitHub\'s answers as Sync to GitHub\'s codes: 404 repo_access_lost, 403 app_cannot_write, protected branch', async () => {
  assert.equal(syncErrorCode({ status: 404 }), 'repo_access_lost')
  assert.equal(syncErrorCode({ status: 403, code: 'github_failed' }), 'app_cannot_write')
  assert.equal(syncErrorCode({ status: 429, code: 'rate_limited' }), null, 'a rate limit retries through the queue')
  assert.equal(syncErrorCode({ status: 502 }), null)
  const w = syncWorld()
  const files = [{ path: 'docs/roadmap/plan.md', content: kept('one') }]
  const gone = { ...w.client, repo: async () => { throw Object.assign(new Error('GitHub answered 404.'), { status: 404 }) } }
  assert.equal((await syncPerform(gone, commitWrite('docs-site', files), { grant: commitGrant('docs-site') })).refused, 'repo_access_lost')
  const readOnly = { ...w.client, createTree: async () => { throw Object.assign(new Error('Resource not accessible by integration'), { status: 403, code: 'github_failed' }) } }
  assert.equal((await syncPerform(readOnly, commitWrite('docs-site', files), { grant: commitGrant('docs-site') })).refused, 'app_cannot_write')
  await syncPerform(w.client, commitWrite('docs-site', files), { grant: commitGrant('docs-site') })
  w.repo().protected.add('docs-site')
  assert.equal((await syncPerform(w.client, commitWrite('docs-site', [{ path: 'docs/roadmap/plan.md', content: kept('two') }]), { grant: commitGrant('docs-site') })).refused, 'protected_branch')
  // a write that is not a sync's keeps failing as before
  await assert.rejects(() => syncPerform(gone, { ...commitWrite('docs-site', files), body: { files, message: 'x' } }, { grant: commitGrant('docs-site') }))
})

test('back from installing the GitHub App: a student account is linked to nothing, and its code is not used', async () => {
  const exchanged = []
  const w = routesWorld({ oauth: { exchange: async (code) => { exchanged.push(code); return 'ghu_x' } }, refusedTo: async (userId) => (userId === 'sam' ? 'no' : null) })
  const res = await w.comeBack({ installation_id: '42', setup_action: 'install', state: signState(SECRET, { userId: 'sam', projectId: 'p1', at: NOW - 60000 }), code: 'abc' }, 'sam')
  assert.equal(res.location, '/projects/p1?github=refused')
  assert.deepEqual(exchanged, [])
  assert.ok(!(await w.stores.installations.userCanSee('sam', '42')))
})

// ---------- the page GitHub's return opens ----------

function returnWorld(extra = {}) {
  const exchanged = []
  const fetch = async (url) => {
    if (visitor(url)) return visitor(url)
    if (`${url}`.includes('/user/installations')) return new Response(JSON.stringify({ installations: [{ id: 42 }] }), { status: 200 })
    throw new Error(`unexpected ${url}`)
  }
  const w = routesWorld({ fetch, apiBase: 'https://api.github.com', oauth: { exchange: async (code) => { exchanged.push(code); return `ghu_${code}` } }, installationInfo: async () => ({ account: 'acme', repos: ['acme/api'] }), ...extra })
  const users = async () => (await w.stores.installations.get('42'))?.users ?? []
  const query = (more = {}) => ({ installation_id: '42', setup_action: 'install', state: signState(SECRET, { userId: 'ana', projectId: 'p1', at: NOW - 60000 }), code: 'abc', ...more })
  return { ...w, exchanged, users, query, page: w.routes.find((r) => r.method === 'GET' && r.path === '/integrations/github/installed'), post: w.routes.find((r) => r.method === 'POST' && r.path === '/integrations/github/installed') }
}

test('the return: opened, finished, opened again', async () => {
  const w = returnWorld()
  const page = response()
  await w.page.handler(request({ body: '', query: w.query() }), page)
  assert.equal(page.statusCode, 200)
  assert.equal(page.headers['Cache-Control'], 'no-store')
  assert.equal(page.headers['Referrer-Policy'], 'no-referrer')
  assert.match(page.headers['Content-Security-Policy'], /default-src 'none'.*connect-src 'self'.*frame-ancestors 'none'/)
  assert.deepEqual(await w.users(), [])
  assert.deepEqual(w.exchanged, [])

  for (const [as, status, error] of [[null, 401, 'signed_out'], ['bo', 403, 'other_account']]) {
    const r = await w.comeBack(w.query(), as)
    assert.equal(r.statusCode, status)
    assert.deepEqual(r.sent, { error })
    assert.ok(RETURN_WORDS[error].signIn && RETURN_WORDS[error].again, 'the page says how to go on')
  }
  assert.deepEqual(await w.users(), [])
  assert.deepEqual(w.exchanged, [])

  assert.equal((await w.comeBack(w.query(), 'ana')).location, '/projects/p1?github=installed')
  assert.deepEqual(await w.users(), ['ana'])
  const twice = await w.comeBack(w.query(), 'ana')
  assert.equal(twice.statusCode, 409)
  assert.deepEqual(twice.sent, { error: 'used' })
  assert.deepEqual(w.exchanged, ['abc'])
  assert.deepEqual(await w.users(), ['ana'])
})

test('the return: two at once, and too late', async () => {
  const w = returnWorld()
  const both = await Promise.all([w.comeBack(w.query(), 'ana'), w.comeBack(w.query(), 'ana')])
  assert.deepEqual(both.map((r) => r.statusCode).sort(), [200, 409])
  assert.deepEqual(w.exchanged, ['abc'])

  // the page stood open past the half hour
  let at = NOW
  const slow = returnWorld({ now: () => at })
  const body = slow.query({ state: signState(SECRET, { userId: 'ana', at: NOW - 29 * 60000 }) })
  at = NOW + 2 * 60000
  const late = response()
  await slow.post.handler({ headers: { 'x-slatebox-login-token': 'ana' }, body }, late)
  assert.equal(late.statusCode, 400)
  assert.deepEqual(late.sent, { error: 'expired' })
  assert.deepEqual(await slow.users(), [])

  for (const personFor of [undefined, async () => { throw new Error('down') }]) {
    const none = returnWorld({ personFor })
    assert.equal((await none.comeBack(none.query(), 'ana')).statusCode, 401)
    assert.deepEqual(await none.users(), [])
  }
  // a body of another shape
  for (const odd of [undefined, null, 'x', {}, { state: 1 }, { ...w.query(), code: { $ne: 1 } }]) {
    const r = response()
    await w.post.handler({ headers: { 'x-slatebox-login-token': 'ana' }, body: odd }, r)
    assert.equal(r.statusCode, 400)
  }
})

test('the return page in a browser: it goes on, or says what to do and tries again', async () => {
  const w = returnWorld()
  const open = async ({ token, answers }) => {
    const res = response()
    await w.page.handler(request({ body: '', query: w.query() }), res)
    const nodes = {}
    const node = (id) => nodes[id] || (nodes[id] = { hidden: false, listeners: {}, addEventListener(kind, fn) { this.listeners[kind] = fn }, setAttribute(k, v) { this[k] = v } })
    const sent = []
    const went = []
    const storage = { token }
    vm.runInNewContext(res.sent.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/)[1], {
      document: { getElementById: node, querySelector: node }, localStorage: { getItem: () => storage.token }, location: { replace: (to) => went.push(to) },
      fetch: async (url, init) => { sent.push({ url, init }); const next = answers.shift(); if (next instanceof Error) throw next; return { json: async () => next } },
    })
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
    await settle()
    return { nodes, sent, went, storage, again: async () => { nodes.again.listeners.click(); await settle() } }
  }
  const good = await open({ token: 'tok', answers: [{ location: '/projects/p1?github=installed' }] })
  assert.deepEqual(good.went, ['/projects/p1?github=installed'])
  assert.equal(good.sent[0].url, '/integrations/github/installed')
  assert.equal(good.sent[0].init.headers['X-Slatebox-Login-Token'], 'tok')
  assert.deepEqual(JSON.parse(good.sent[0].init.body), { state: w.query().state, installation_id: '42', code: 'abc' })

  // a phone app's own browser has nobody signed in: sign in there, then Try again
  const inApp = await open({ token: null, answers: [{ location: '/projects' }] })
  assert.equal(inApp.sent.length, 0)
  assert.equal(inApp.nodes.title.textContent, RETURN_WORDS.signed_out.title)
  assert.deepEqual([inApp.nodes.signin.hidden, inApp.nodes.again.hidden, inApp.nodes.open.hidden], [false, false, true])
  inApp.storage.token = 'tok'
  await inApp.again()
  assert.deepEqual(inApp.went, ['/projects'])

  for (const [answer, words] of [[{ error: 'other_account' }, 'other_account'], [{ error: 'used' }, 'used'], [{ error: 'expired' }, 'expired'], [new Error('offline'), 'failed'], [{ error: 'what' }, 'failed'], [{ location: '//elsewhere.example' }, 'failed'], [{ location: 'https://elsewhere.example' }, 'failed']]) {
    const page = await open({ token: 'tok', answers: [answer] })
    assert.deepEqual(page.went, [])
    assert.equal(page.nodes.title.textContent, RETURN_WORDS[words].title)
  }
})

test('the return on a server with its own App', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const own = { appId: '9', slug: 'acme-slatebox', clientId: 'Iv1.own', clientSecret: 'cs_own', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_own', webUrl: 'https://github.acme.test', apiUrl: 'https://github.acme.test/api/v3' }
  const asked = []
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
  const fetch = async (input, init = {}) => {
    const url = `${input}`
    asked.push(url)
    if (url === `${own.webUrl}/login/oauth/access_token`) return json({ access_token: JSON.parse(init.body).client_id === own.clientId ? 'ghu_own' : null })
    if (visitor(url)) return visitor(url)
    if (url.startsWith(`${own.apiUrl}/user/installations`)) return json({ installations: [{ id: 7 }] })
    if (url === `${own.apiUrl}/app/installations/7`) return json({ id: 7, account: { login: 'acme', type: 'Organization' }, repository_selection: 'selected' })
    if (url === `${own.apiUrl}/app/installations/7/access_tokens`) return json({ token: 'ghs_own', expires_at: new Date(NOW + 3600e3).toISOString() }, 201)
    if (url.startsWith(`${own.apiUrl}/installation/repositories`)) return json({ repositories: [{ full_name: 'acme/api' }] })
    throw new Error(`unexpected ${url}`)
  }
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const vendor = createVendor({ collections, settings: () => own, fetch, now: () => NOW, origin: () => 'https://slatebox.acme.test', personFor: async (req) => req.headers['x-slatebox-login-token'] || null })
  const state = new URL(await vendor.installUrl('ana')).searchParams.get('state')
  const post = vendor.routes().find((r) => r.method === 'POST' && r.path === '/integrations/github/installed')
  const go = async (as) => {
    const res = response()
    await post.handler({ headers: { 'x-slatebox-login-token': as }, body: { state, installation_id: '7', code: 'c1' } }, res)
    return res.sent
  }
  assert.deepEqual(await go('bo'), { error: 'other_account' })
  assert.deepEqual(asked, [])
  assert.deepEqual(await go('ana'), { location: '/projects?github=installed' })
  assert.deepEqual((await vendor.stores.installations.forUser('ana')).map((i) => i.installationId), ['7'])
  assert.deepEqual(await vendor.stores.installations.forUser('bo'), [])
  assert.ok(asked.every((url) => url.startsWith(own.webUrl)))
})
