// Slack's and Linear's Connect from the recipe install wizard: the sign-in flow carries the wizard's
// address (worked out on the server for the install's own person: install-return.mjs), and the
// callback sends this same tab back there, saying how it went, instead of the close-this-window page.
// Anything that is not the wizard's own address shape is never kept or followed.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createSignIn } from '../enterprise/server/signin.mjs'
import { COOKIE_PREFIX, signInRoutes } from '../enterprise/server/routes.mjs'
import { WIZARD_RETURN } from '../enterprise/server/recipes/install-return.mjs'

const NOW = Date.UTC(2026, 10, 30, 12)
const ORIGIN = 'https://app.test'
const WIZARD = `/recipes/install/slack-decision-log?i=${'B'.repeat(22)}`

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
      const row = [...rows.values()].find((r) => r.stateHash === stateHash && !r.taken)
      if (!row) return null
      row.taken = true
      return { ...row }
    },
    update: async (id, set) => { Object.assign(rows.get(id) || {}, set) },
  }
}

function world() {
  const flows = memoryFlows()
  let state = null
  const signIn = createSignIn({
    flows, clients: {}, vault: { available: () => true }, master: null, fetch: async () => new Response('{}'), origin: () => ORIGIN, now: () => NOW,
    natives: { slack: async () => ({ host: 'slack.com' }) },
  })
  const authorize = (s, redirectUri) => { state = s; return `https://slack.com/oauth/v2/authorize?state=${s}&redirect_uri=${encodeURIComponent(redirectUri)}` }
  const routes = signInRoutes({ signIn: () => signIn, origin: () => ORIGIN, userFor: async () => 'ana' })
  const callback = routes.find((r) => r.method === 'GET' && /callback/.test(r.path))
  const start = routes.find((r) => r.method === 'POST' && /start/.test(r.path))
  return { flows, signIn, authorize, state: () => state, callback, start }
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

async function begin(w, returnTo) {
  const { flowId } = await w.signIn.startNative({ userId: 'ana', kind: 'slack', issuer: 'https://slack.com', authorize: w.authorize, returnTo })
  const res = response()
  await w.start.handler({ body: { flow: flowId }, headers: {} }, res)
  const binding = String(res.headers['set-cookie']).split(';')[0].split('=')[1]
  return { flowId, cookie: `${COOKIE_PREFIX}${flowId}=${binding}` }
}

test('the wizard\'s address is the only shape a sign-in keeps to go back to', () => {
  assert.ok(WIZARD_RETURN.test(WIZARD))
  for (const bad of ['https://evil.example/recipes/install/x?i=' + 'B'.repeat(22), '//evil.example', '/recipes/install/x?i=short', `/recipes/install/x?i=${'B'.repeat(22)}&next=//evil`, '/projects']) assert.equal(WIZARD_RETURN.test(bad), false, bad)
})

test('Connect from the wizard: Allow on Slack comes back to the wizard in the same tab, saying it connected', async () => {
  const w = world()
  const { flowId, cookie } = await begin(w, WIZARD)
  assert.equal(w.flows.rows.get(flowId).returnTo, WIZARD)
  const res = response()
  await w.callback.handler({ query: { state: w.state(), code: 'c1' }, headers: { cookie } }, res)
  assert.equal(res.statusCode, 302)
  assert.equal(res.headers.location, `${ORIGIN}${WIZARD}&slack=connected`)
})

test('canceled at Slack: back to the wizard, saying so', async () => {
  const w = world()
  const { cookie } = await begin(w, WIZARD)
  const res = response()
  await w.callback.handler({ query: { state: w.state(), error: 'access_denied' }, headers: { cookie } }, res)
  assert.equal(res.headers.location, `${ORIGIN}${WIZARD}&slack=cancelled`)
})

test('a flow begun without the wizard (or with any other address) ends on its own page, as before', async () => {
  for (const returnTo of [null, 'https://evil.example/x', '/projects']) {
    const w = world()
    const { flowId, cookie } = await begin(w, returnTo)
    assert.equal(w.flows.rows.get(flowId).returnTo, undefined, String(returnTo))
    const res = response()
    await w.callback.handler({ query: { state: w.state(), code: 'c1' }, headers: { cookie } }, res)
    assert.equal(res.statusCode, 200)
    assert.match(String(res.body), /data-agent-sign-in="done"/)
  }
})

test('another browser (no binding cookie) cannot finish it, and is not sent anywhere but back to the wizard\'s refusal', async () => {
  const w = world()
  await begin(w, WIZARD)
  const res = response()
  await w.callback.handler({ query: { state: w.state(), code: 'c1' }, headers: {} }, res)
  assert.equal(res.headers.location, `${ORIGIN}${WIZARD}&slack=refused`)
})
