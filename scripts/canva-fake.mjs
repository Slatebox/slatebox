// A stubbed Canva for the tests: Canva's Connect API as https://www.canva.dev/docs/connect/ describes
// it (OAuth token and revoke, users/me, designs, export formats, and the async export, import and
// asset upload jobs), answered in memory. No network: every request lands in `requests`.
// Shared by scripts/canva-connect.test.mjs and scripts/canva-import.test.mjs.
import { createCanvaService, CANVA_SCOPES } from '../enterprise/server/canva/canva.mjs'
import { createVault } from '../enterprise/server/credentials.mjs'
import { memoryCredentials, testMaster } from './connect-test-kit.mjs'

export const CLIENT = Object.freeze({ clientId: 'OC-AZslatebox1', clientSecret: 'cnvca_test_secret' })
export const BASIC = 'Basic ' + Buffer.from(`${CLIENT.clientId}:${CLIENT.clientSecret}`).toString('base64')

const answer = (status, body, headers = {}) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

/**
 * options:
 *   scope        what the token endpoint grants (default: everything Slatebox asks for)
 *   designs      the person's designs (Canva's own item shape)
 *   formats      a design's export formats ({ pptx: {}, png: {} }), or null for a 404 there
 *   rounds       polls a job answers in_progress before it is done
 *   exportJob(format) → the finished export job (default: success with canva.com addresses)
 *   importJob(), uploadJob() → the finished job (default: success)
 *   expireOnce   the first API call answers 401 (an access token Canva no longer takes)
 *   throttle     every API call answers 429 with this Retry-After
 */
export function fakeCanva({ scope = CANVA_SCOPES.join(' '), designs = null, formats = { pptx: {}, png: {}, pdf: {} }, rounds = 1, exportJob = null, importJob = null, uploadJob = null, expireOnce = false, throttle = null } = {}) {
  const requests = []
  const state = { tokens: new Set(), refreshes: new Set(), issued: 0, revoked: [], jobs: new Map(), expireOnce }
  const items = designs || [
    { id: 'DAF_LAUNCH01', title: 'Launch plan', urls: { edit_url: 'https://www.canva.com/design/DAF_LAUNCH01/e/edit', view_url: 'https://www.canva.com/design/DAF_LAUNCH01/v/view' }, thumbnail: { url: 'https://document-export.canva.com/t1.png' }, page_count: 3 },
    { id: 'DAF_POSTER2', title: 'Event\u0000 Poster', urls: { view_url: 'https://evil.example/x' }, thumbnail: { url: 'https://evil.example/pixel.png' } },
    { id: 'not-a-design', title: 'x' },
  ]
  const issue = () => {
    state.issued += 1
    const access = `AT${state.issued}`
    const refresh = `RT${state.issued}`
    state.tokens.add(access)
    state.refreshes.add(refresh)
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 14400, scope }
  }
  const job = (kind, finish) => {
    const id = `${kind}-${state.jobs.size + 1}`
    state.jobs.set(id, { left: rounds, finish })
    return { job: { id, status: 'in_progress' } }
  }
  const poll = (id) => {
    const found = state.jobs.get(id)
    if (!found) return answer(404, { code: 'not_found', message: 'no such job' })
    if (found.left > 0) {
      found.left -= 1
      return answer(200, { job: { id, status: 'in_progress' } })
    }
    return answer(200, { job: { id, ...found.finish() } })
  }

  async function fetch(input, init = {}) {
    const url = new URL(String(input))
    const method = (init.method || 'GET').toUpperCase()
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]))
    const body = init.body
    requests.push({ method, url: url.href, path: url.pathname, headers, body })
    if (url.origin !== 'https://api.canva.com') return answer(404, {})
    // OAuth: Basic client auth, PKCE verifier on the code, single-use refresh tokens.
    if (url.pathname === '/rest/v1/oauth/token') {
      if (headers.authorization !== BASIC) return answer(401, { error: 'invalid_client' })
      const params = new URLSearchParams(String(body))
      if (params.get('grant_type') === 'authorization_code') {
        if (params.get('code') !== 'CODE1' || !/^[A-Za-z0-9._~-]{43,128}$/.test(params.get('code_verifier') || '')) return answer(400, { error: 'invalid_grant' })
        return answer(200, issue())
      }
      if (params.get('grant_type') === 'refresh_token') {
        const old = params.get('refresh_token')
        if (!state.refreshes.has(old)) return answer(400, { error: 'invalid_grant' })
        state.refreshes.delete(old)
        return answer(200, issue())
      }
      return answer(400, { error: 'unsupported_grant_type' })
    }
    if (url.pathname === '/rest/v1/oauth/revoke') {
      if (headers.authorization !== BASIC) return answer(401, { code: 'invalid_client' })
      const token = new URLSearchParams(String(body)).get('token')
      state.revoked.push(token)
      state.tokens.delete(token)
      state.refreshes.delete(token)
      return answer(200, {})
    }
    const bearer = String(headers.authorization || '').replace(/^Bearer /, '')
    if (state.expireOnce) {
      state.expireOnce = false
      state.tokens.delete(bearer)
    }
    if (!state.tokens.has(bearer)) return answer(401, { code: 'invalid_access_token', message: 'token expired' })
    if (throttle) return answer(429, { code: 'too_many_requests', message: 'slow down' }, { 'retry-after': String(throttle) })
    const path = url.pathname.replace(/^\/rest/, '')
    if (method === 'GET' && path === '/v1/users/me') return answer(200, { team_user: { user_id: 'UAbc1', team_id: 'TAbc1' } })
    if (method === 'GET' && path === '/v1/designs') return answer(200, { items, ...(url.searchParams.get('continuation') ? {} : { continuation: 'NEXT' }) })
    let m
    if (method === 'GET' && (m = /^\/v1\/designs\/([^/]+)\/export-formats$/.exec(path))) return formats ? answer(200, { formats }) : answer(404, { code: 'design_not_found' })
    if (method === 'GET' && (m = /^\/v1\/designs\/([^/]+)$/.exec(path))) {
      const found = items.find((d) => d.id === decodeURIComponent(m[1]))
      return found ? answer(200, { design: { ...found, title: `${found.title} Q1` } }) : answer(404, { code: 'design_not_found', message: 'no' })
    }
    if (method === 'POST' && path === '/v1/exports') {
      const asked = JSON.parse(String(body))
      return answer(200, job('export', () => (exportJob ? exportJob(asked.format.type, asked) : { status: 'success', urls: asked.format.type === 'pptx' ? ['https://export-download.canva.com/E.pptx'] : ['https://export-download.canva.com/P1.png', 'https://export-download.canva.com/P2.png'] })))
    }
    if (method === 'GET' && (m = /^\/v1\/exports\/([^/]+)$/.exec(path))) return poll(decodeURIComponent(m[1]))
    if (method === 'POST' && path === '/v1/imports') {
      return answer(200, job('import', () => (importJob ? importJob() : { status: 'success', result: { designs: [{ id: 'DAFmade0001', title: 'Launch plan', urls: { edit_url: 'https://www.canva.com/design/DAFmade0001/abc/edit', view_url: 'https://www.canva.com/design/DAFmade0001/abc/view' }, page_count: 1 }] } })))
    }
    if (method === 'GET' && (m = /^\/v1\/imports\/([^/]+)$/.exec(path))) return poll(decodeURIComponent(m[1]))
    if (method === 'POST' && path === '/v1/asset-uploads') {
      return answer(200, job('upload', () => (uploadJob ? uploadJob() : { status: 'success', asset: { id: 'MAupload1', type: 'image', name: 'Launch plan', thumbnail: { url: 'https://document-export.canva.com/a1.png', width: 10, height: 10 } } })))
    }
    if (method === 'GET' && (m = /^\/v1\/asset-uploads\/([^/]+)$/.exec(path))) return poll(decodeURIComponent(m[1]))
    return answer(404, { code: 'not_found' })
  }
  return { fetch, requests, state }
}

/**
 * The real Canva service (and the real vault, sealed under a test key) over the stubbed Canva.
 * connected: ana has signed in already (her tokens sealed, her Canva row active).
 */
export async function canvaRig({ app = CLIENT, connected = true, enabled = true, ...options } = {}) {
  const canva = fakeCanva(options)
  const vault = createVault({ store: memoryCredentials(), master: testMaster(), fetch: canva.fetch, secretFor: async (registration) => (registration.provider === 'canva' ? app?.clientSecret || null : null) })
  const accounts = new Map()
  const accountStore = { get: async (id) => accounts.get(id) || null, put: async (doc) => { accounts.set(doc._id, { ...(accounts.get(doc._id) || {}), ...doc }) }, remove: async (id) => { accounts.delete(id) } }
  const started = []
  const signIn = { startNative: async (args) => { started.push(args); return { flowId: 'f1', authHost: new URL(args.authorize('state1', 'https://app.example/connectors/oauth/callback', 'C'.repeat(43))).host } } }
  const audits = []
  const sleeps = []
  let clock = Date.UTC(2026, 11, 3)
  const service = createCanvaService({
    vault,
    accounts: accountStore,
    signIn,
    fetch: canva.fetch,
    apps: async () => (app ? { canva: app } : {}),
    enabled: async () => enabled,
    audit: (entry) => audits.push(entry),
    now: () => clock,
    sleep: async (ms) => { sleeps.push(ms); clock += ms },
    log: { warn: () => {} },
  })
  if (connected) await service.finishInstall({ userId: 'ana', redirectUri: 'https://app.example/connectors/oauth/callback' }, 'CODE1', { verifier: 'v'.repeat(43) })
  canva.requests.length = 0
  return { ...canva, service, vault, accounts, started, audits, sleeps, tick: (ms) => { clock += ms } }
}
