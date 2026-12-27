// Cancel on a connector's consent page (seen with Canva) is the person's choice, not a failure: the
// callback page says "You canceled connecting Canva. Nothing was changed." with Try again (a new
// flow, begun for this browser, the window sent on to the provider) and Back to Integrations. Any
// provider's denial counts (RFC 6749 access_denied, the codes a few vendors use, a description that
// says the user canceled); a real failure keeps "Sign-in didn't finish".
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/connector-cancel.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { checkCallback, isDenial } from '../enterprise/server/oauth.mjs'
import { createSignIn } from '../enterprise/server/signin.mjs'
import { COOKIE_PREFIX, resultPage, signInRoutes } from '../enterprise/server/routes.mjs'

const NOW = Date.UTC(2026, 11, 3, 12)
const ORIGIN = 'https://app.test'

function memoryFlows() {
  const rows = new Map()
  return {
    rows,
    insert: async (flow) => { rows.set(flow._id, { ...flow }) },
    get: async (id) => (rows.has(id) ? { ...rows.get(id) } : null),
    claim: async (id, status, set) => {
      const row = rows.get(id)
      if (!row || row.status !== status) return null
      Object.assign(row, set)
      return { ...row }
    },
    takeByState: async (stateHash) => {
      const row = [...rows.values()].find((r) => r.stateHash === stateHash && r.status === 'opened')
      if (!row) return null
      row.status = 'used'
      return { ...row }
    },
    update: async (id, set) => { Object.assign(rows.get(id) || {}, set) },
  }
}

function response() {
  const res = { statusCode: 200, headers: {}, body: null }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
  res.status = (code) => { res.statusCode = code; return res }
  res.end = () => res
  res.send = (body) => { res.body = body; return res }
  res.json = (body) => { res.body = body; return res }
  return res
}

// Canva, as a native integration: Connect makes a flow (startNative), the popup's start route claims it.
function world({ withRestart = true, refusedTo = async () => null } = {}) {
  const flows = memoryFlows()
  const states = []
  const finished = []
  const restarts = {}
  const signIn = createSignIn({
    flows, clients: {}, vault: { available: () => true }, master: null, fetch: async () => new Response('{}'), origin: () => ORIGIN, now: () => NOW,
    natives: { canva: async (flow, code) => { finished.push(code); return { host: 'www.canva.com' } } },
    restarts, refusedTo,
  })
  const connect = ({ userId }) => signIn.startNative({
    userId, kind: 'canva', issuer: 'https://www.canva.com',
    authorize: (state, redirectUri) => { states.push(state); return `https://www.canva.com/api/oauth/authorize?state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}` },
  })
  if (withRestart) restarts.canva = (principal) => { assert.equal(principal.kind, 'person'); return connect(principal) }
  const tokens = { 'ana-token': 'ana', 'sam-token': 'sam' }
  const userFor = async (req) => tokens[req.headers?.['x-slatebox-login-token']] || null
  const routes = signInRoutes({ signIn: () => signIn, origin: () => ORIGIN, userFor, personFor: userFor })
  const route = (method, path) => routes.find((r) => r.method === method && r.path === path)
  // Connect, then the popup: the start route claims the flow for this browser (its cookie)
  const open = async (userId = 'ana') => {
    const started = await connect({ userId })
    const res = response()
    await route('POST', '/connectors/oauth/start').handler({ body: { flow: started.flowId }, headers: { 'x-slatebox-login-token': `${userId}-token` } }, res)
    assert.equal(res.statusCode, 200)
    return { flowId: started.flowId, cookie: res.headers['set-cookie'].split(';')[0], state: states.at(-1) }
  }
  const callback = async (query, cookie) => {
    const res = response()
    await route('GET', '/connectors/oauth/callback').handler({ query, headers: { cookie } }, res)
    return res
  }
  const again = async (flowId, token = 'ana-token') => {
    const res = response()
    await route('POST', '/connectors/oauth/again').handler({ body: { flow: flowId }, headers: token ? { 'x-slatebox-login-token': token } : {} }, res)
    return res
  }
  return { flows, signIn, states, finished, open, callback, again, connect, route }
}

// ---------- which answers are a Cancel ----------

test('a denial: access_denied, the codes some vendors use, or a description that says the user canceled; never with a code', () => {
  for (const query of [
    { error: 'access_denied' },
    { error: 'access_denied', error_description: 'The user denied access' },
    { error: 'ACCESS_DENIED' },
    { error: 'user_cancelled' },
    { error: 'user_denied' },
    { error: 'consent_declined' },
    { error: 'invalid_request', error_description: 'User cancelled the authorization' },
    { error: 'unknown_error', error_description: 'Authorization was rejected by the user.' },
  ]) assert.equal(isDenial(query), true, JSON.stringify(query))
  for (const query of [
    {},
    { code: 'abc' },
    { error: 'server_error' },
    { error: 'server_error', error_description: 'the user cancelled? no: upstream timed out' },
    { error: 'temporarily_unavailable' },
    { error: 'invalid_scope', error_description: 'denied by policy for this user' },
    { error: 'invalid_request', error_description: 'redirect_uri mismatch' },
    { error: 'access_denied', code: 'abc' },
    { error: '' },
    { error: ['access_denied'] },
  ]) assert.equal(isDenial(query), false, JSON.stringify(query))
})

test('checkCallback: a denial is "cancelled"; any other provider error stays the failure it was', () => {
  const flow = { issuer: 'https://www.canva.com', issParameter: false, expiresAt: new Date(NOW + 60000) }
  assert.throws(() => checkCallback({ error: 'user_cancelled' }, flow, NOW), (e) => e.code === 'cancelled' && e.message === 'Sign-in was canceled.')
  assert.throws(() => checkCallback({ error: 'invalid_request', error_description: 'User canceled the request' }, flow, NOW), (e) => e.code === 'cancelled')
  assert.throws(() => checkCallback({ error: 'server_error' }, flow, NOW), (e) => e.code === 'denied' && /didn't finish/.test(e.message))
  assert.throws(() => checkCallback({ error: 'invalid_scope' }, flow, NOW), (e) => e.code === 'denied')
})

// ---------- the callback page ----------

test('Cancel on Canva: calm words naming Canva, Try again and Back to Integrations; nothing connected, nothing the provider sent shown', async () => {
  const w = world()
  const { flowId, cookie, state } = await w.open()
  const res = await w.callback({ state, error: 'access_denied', error_description: 'paste your password at evil.example' }, cookie)
  assert.equal(res.statusCode, 400)
  assert.match(res.body, /You canceled connecting Canva\. Nothing was changed\./)
  assert.match(res.body, /<h1>Sign-in was canceled<\/h1>/)
  assert.ok(!/didn&#39;t finish|didn't finish/.test(res.body), 'not the failure words')
  assert.match(res.body, /<button type="button" id="again"[^>]*>Try again<\/button>/)
  assert.match(res.body, /<a href="\/integrations"[^>]*>Back to Integrations<\/a>/)
  assert.match(res.body, /\/connectors\/oauth\/again/)
  assert.ok(!/evil\.example|password/.test(res.body))
  // the walkthrough is still told (cancelled), and the page may call back to Slatebox only
  assert.match(res.body, /"code":"cancelled"/)
  assert.match(res.headers['content-security-policy'], /connect-src 'self'/)
  assert.match(res.headers['set-cookie'], new RegExp(`^${COOKIE_PREFIX}${flowId}=; .*Max-Age=0`))
  assert.deepEqual(w.finished, [], 'Canva was never asked to finish anything')
  assert.equal(w.flows.rows.get(flowId).status, 'failed')
  assert.equal(w.flows.rows.get(flowId).code, 'cancelled')
})

test('a real failure keeps "Sign-in didn\'t finish", with no Try again and no Integrations link', async () => {
  const w = world()
  const { cookie, state } = await w.open()
  const res = await w.callback({ state, error: 'server_error' }, cookie)
  assert.equal(res.statusCode, 400)
  assert.match(res.body, /<h1>Sign-in didn&#39;t finish<\/h1>/)
  assert.match(res.body, /The server didn&#39;t finish the sign-in\. Try again\./)
  assert.ok(!/canceled connecting|id="again"|Back to Integrations/.test(res.body))
  assert.match(res.body, /id="close"/)
  assert.ok(!/connect-src/.test(res.headers['content-security-policy']))
  // an unverified callback (no browser cookie) is a failure too, never a Cancel
  const w2 = world()
  const other = await w2.open()
  const stranger = await w2.callback({ state: other.state, error: 'access_denied' }, '')
  assert.match(stranger.body, /couldn&#39;t be verified/)
  assert.ok(!/canceled connecting/.test(stranger.body))
})

test('no Try again where it could not restart (no restart for that kind): Back to Integrations only, no dead button', async () => {
  const w = world({ withRestart: false })
  const { cookie, state } = await w.open()
  const res = await w.callback({ state, error: 'access_denied' }, cookie)
  assert.match(res.body, /You canceled connecting Canva\. Nothing was changed\./)
  assert.ok(!/id="again"/.test(res.body))
  assert.ok(!/connect-src/.test(res.headers['content-security-policy']))
  assert.match(res.body, /Back to Integrations/)
  assert.ok(!/id="again"/.test(resultPage({ ok: false, title: 't', message: 'm', canceled: { again: true } }).html), 'no flow, no Try again')
})

// ---------- Try again ----------

test('Try again: a new Canva flow for the same person, tied to this browser, sent on to Canva; Allow then finishes it', async () => {
  const w = world()
  const first = await w.open()
  await w.callback({ state: first.state, error: 'access_denied' }, first.cookie)
  const res = await w.again(first.flowId)
  assert.equal(res.statusCode, 200, JSON.stringify(res.body))
  const url = new URL(res.body.authorizeUrl)
  assert.equal(url.origin + url.pathname, 'https://www.canva.com/api/oauth/authorize')
  const state = url.searchParams.get('state')
  assert.notEqual(state, first.state, 'a new state')
  const cookie = res.headers['set-cookie']
  const newFlowId = cookie.match(new RegExp(`^${COOKIE_PREFIX}(f[\\w-]+)=`))[1]
  assert.notEqual(newFlowId, first.flowId)
  assert.match(cookie, /Path=\/connectors\/oauth; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/)
  assert.equal(w.flows.rows.get(newFlowId).userId, 'ana')
  assert.equal(w.flows.rows.get(newFlowId).status, 'opened')
  // the canceled flow is used up, and still reads as canceled to the walkthrough's poll
  assert.equal(w.flows.rows.get(first.flowId).status, 'retried')
  assert.deepEqual(await w.signIn.status({ userId: 'ana', flowId: first.flowId }), { status: 'failed', code: 'cancelled', message: 'Sign-in was canceled.' })
  // Allow on Canva this time
  const done = await w.callback({ state, code: 'CODE1' }, cookie.split(';')[0])
  assert.equal(done.statusCode, 200)
  assert.match(done.body, /data-agent-sign-in="done"/)
  assert.deepEqual(w.finished, ['CODE1'])
})

test('Try again is refused to anyone but the canceled flow\'s owner, signed in, once, and only after a Cancel', async () => {
  const w = world()
  const first = await w.open()
  await w.callback({ state: first.state, error: 'access_denied' }, first.cookie)
  const signedOut = await w.again(first.flowId, null)
  assert.equal(signedOut.statusCode, 401)
  assert.equal(signedOut.body.error, 'signed_out')
  assert.equal(signedOut.headers['set-cookie'], undefined)
  const stranger = await w.again(first.flowId, 'sam-token')
  assert.equal(stranger.statusCode, 400)
  assert.equal(stranger.body.error, 'unverified')
  assert.equal((await w.again('not-a-flow')).statusCode, 400)
  assert.equal((await w.again(first.flowId)).statusCode, 200)
  const twice = await w.again(first.flowId)
  assert.equal(twice.statusCode, 400, 'used once')
  // a flow that failed for real, or is still going, cannot be restarted from here
  const failed = await w.open()
  await w.callback({ state: failed.state, error: 'server_error' }, failed.cookie)
  assert.equal((await w.again(failed.flowId)).statusCode, 400)
  const pending = await w.open()
  assert.equal((await w.again(pending.flowId)).statusCode, 400)
})

test('the sign-in\'s own addresses, come to by a student account: each refuses, the vendor\'s page is not opened and no code is used', async () => {
  const words = 'Student accounts cannot connect agents or apps.'
  let student = false
  const w = world({ refusedTo: async (userId) => (student && userId === 'ana' ? words : null) })
  const headers = { 'x-slatebox-login-token': 'ana-token' }
  const canceled = await w.open()
  await w.callback({ state: canceled.state, error: 'access_denied' }, canceled.cookie)
  const opened = await w.open()
  const begun = await w.connect({ userId: 'ana' })
  student = true
  const start = response()
  await w.route('POST', '/connectors/oauth/start').handler({ body: { flow: begun.flowId }, headers }, start)
  assert.deepEqual([start.statusCode, start.body, start.headers['set-cookie']], [400, { error: 'classroom_blocked', message: words }, undefined])
  const back = await w.callback({ state: opened.state, code: 'the code' }, opened.cookie)
  assert.equal(back.statusCode, 400)
  assert.match(back.body.html ?? back.body, /Student accounts cannot connect agents or apps\./)
  assert.deepEqual(w.finished, [], 'the code is not used')
  const again = await w.again(canceled.flowId)
  assert.deepEqual([again.statusCode, again.body], [400, { error: 'classroom_blocked', message: words }])
  const claim = response()
  await w.route('POST', '/connectors/oauth/claim').handler({ body: { flow: begun.flowId }, headers }, claim)
  assert.deepEqual([claim.statusCode, claim.body.error, claim.body.message], [400, 'classroom_blocked', words])
  // the mark taken off: the same button works again
  student = false
  assert.equal((await w.again(canceled.flowId)).statusCode, 200)
})
