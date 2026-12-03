// A stub LMS for the LTI tests: an LTI 1.3 platform with its own RSA key that signs launches,
// serves its JWKS, answers Dynamic Registration, gives service tokens (checking the tool's signed
// client assertion against the tool's JWKS), a paged class list and grade columns. No network:
// fetch() answers from memory, and every request is recorded in calls.
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'

const require = createRequire(import.meta.url)
const jose = require('../web/app/server/sso/native.cjs').jose

export const LTI = 'https://purl.imsglobal.org/spec/lti/claim/'
export const ROLE = {
  instructor: 'http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor',
  learner: 'http://purl.imsglobal.org/vocab/lis/v2/membership#Learner',
  ta: 'http://purl.imsglobal.org/vocab/lis/v2/membership/Instructor#TeachingAssistant',
  institutionAdmin: 'http://purl.imsglobal.org/vocab/lis/v2/institution/person#Administrator',
}

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

export async function createStubPlatform({ issuer = 'https://lms.example.edu', clientId = 'slatebox-client-1', deploymentId = 'dep-1', toolJwks, product = 'canvas' } = {}) {
  const { publicKey, privateKey } = await jose.generateKeyPair('RS256', { extractable: true })
  const kid = 'lms-key-1'
  const publicJwk = { ...(await jose.exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' }
  const stub = {
    issuer,
    clientId,
    deploymentId,
    privateKey,
    kid,
    calls: [],
    scores: [],
    registered: null,
    tokensGiven: 0,
    members: [],
    pageSize: 2,
    tokenAudience: `${issuer}/login/oauth2/token`,
    platform: {
      name: 'Test LMS',
      issuer,
      clientId,
      deploymentIds: [deploymentId],
      authLoginUrl: `${issuer}/api/lti/authorize_redirect`,
      authTokenUrl: `${issuer}/login/oauth2/token`,
      keysetUrl: `${issuer}/api/lti/security/jwks`,
    },
  }

  /** A launch id_token, signed by the LMS (or by another key, alg, … when overridden). */
  stub.idToken = async ({ nonce, claims = {}, sign = {} } = {}) => {
    const at = Math.floor((sign.now ?? Date.now()) / 1000)
    const payload = {
      iss: issuer,
      aud: clientId,
      sub: 'lms-user-teacher',
      iat: at,
      exp: at + 300,
      nonce,
      name: 'Pat Teacher',
      given_name: 'Pat',
      family_name: 'Teacher',
      email: 'pat@school.example.edu',
      [`${LTI}message_type`]: 'LtiResourceLinkRequest',
      [`${LTI}version`]: '1.3.0',
      [`${LTI}deployment_id`]: deploymentId,
      [`${LTI}target_link_uri`]: 'https://app.test/lti/launch',
      [`${LTI}resource_link`]: { id: 'rl-1', title: 'Week 1 map' },
      [`${LTI}roles`]: [ROLE.instructor],
      [`${LTI}context`]: { id: 'course-101', title: 'Biology 101', label: 'BIO101' },
      'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice': { context_memberships_url: `${issuer}/api/lti/courses/101/names_and_roles`, service_versions: ['2.0'] },
      'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': {
        scope: ['https://purl.imsglobal.org/spec/lti-ags/scope/lineitem', 'https://purl.imsglobal.org/spec/lti-ags/scope/score', 'https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly'],
        lineitems: `${issuer}/api/lti/courses/101/line_items`,
        lineitem: `${issuer}/api/lti/courses/101/line_items/7?x=1`,
      },
      ...claims,
    }
    for (const [name, value] of Object.entries(payload)) if (value === undefined) delete payload[name]
    const key = sign.key || privateKey
    return new jose.SignJWT(payload).setProtectedHeader({ alg: sign.alg || 'RS256', kid: sign.kid || kid, typ: 'JWT' }).sign(key)
  }

  const openidConfiguration = () => ({
    issuer,
    authorization_endpoint: stub.platform.authLoginUrl,
    token_endpoint: stub.platform.authTokenUrl,
    jwks_uri: stub.platform.keysetUrl,
    registration_endpoint: `${issuer}/api/lti/registrations`,
    scopes_supported: ['openid', 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem', 'https://purl.imsglobal.org/spec/lti-ags/scope/score', 'https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly', 'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly'],
    'https://purl.imsglobal.org/spec/lti-platform-configuration': {
      product_family_code: product,
      version: '1.0',
      messages_supported: [{ type: 'LtiResourceLinkRequest' }, { type: 'LtiDeepLinkingRequest' }],
    },
  })

  stub.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.href)
    const method = (init.method || 'GET').toUpperCase()
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]))
    stub.calls.push({ method, url: url.href, headers, body: init.body })
    if (url.origin !== issuer) return json({ error: 'unknown host' }, 404)
    const bearer = headers.authorization?.replace(/^Bearer /, '')
    if (url.pathname === '/api/lti/security/jwks') return json({ keys: [publicJwk] })
    if (url.pathname === '/.well-known/openid-configuration') {
      if (bearer !== 'reg-token-1') return json({ error: 'unauthorized' }, 401)
      return json(stub.badConfig ? { ...openidConfiguration(), ...stub.badConfig } : openidConfiguration())
    }
    if (url.pathname === '/api/lti/registrations' && method === 'POST') {
      if (bearer !== 'reg-token-1') return json({ error: 'unauthorized' }, 401)
      stub.registered = JSON.parse(init.body)
      return json({ ...stub.registered, client_id: clientId, 'https://purl.imsglobal.org/spec/lti-tool-configuration': { ...stub.registered['https://purl.imsglobal.org/spec/lti-tool-configuration'], deployment_id: deploymentId } })
    }
    if (url.pathname === '/login/oauth2/token' && method === 'POST') {
      const form = new URLSearchParams(init.body)
      if (form.get('grant_type') !== 'client_credentials') return json({ error: 'unsupported_grant_type' }, 400)
      if (form.get('client_assertion_type') !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer') return json({ error: 'invalid_client' }, 400)
      try {
        const { payload } = await jose.jwtVerify(form.get('client_assertion'), jose.createLocalJWKSet(await toolJwks()), { issuer: clientId, subject: clientId, audience: stub.tokenAudience })
        if (!payload.jti) throw new Error('no jti')
      } catch (error) {
        return json({ error: 'invalid_client', error_description: error.message }, 401)
      }
      stub.tokensGiven += 1
      return json({ access_token: `svc-${stub.tokensGiven}-${randomBytes(4).toString('hex')}`, token_type: 'Bearer', expires_in: 3600, scope: form.get('scope') })
    }
    if (url.pathname === '/api/lti/courses/101/names_and_roles') {
      if (!bearer?.startsWith('svc-')) return json({ error: 'unauthorized' }, 401)
      const page = Number(url.searchParams.get('page') || 1)
      const slice = stub.members.slice((page - 1) * stub.pageSize, page * stub.pageSize)
      const more = page * stub.pageSize < stub.members.length
      const next = stub.nextOrigin ? `${stub.nextOrigin}/steal?page=${page + 1}` : `${issuer}/api/lti/courses/101/names_and_roles?page=${page + 1}`
      return json({ id: url.href, context: { id: 'course-101', title: 'Biology 101' }, members: slice }, 200, more ? { link: `<${next}>; rel="next"` } : {})
    }
    if (url.pathname.startsWith('/api/lti/courses/101/line_items')) {
      if (!bearer?.startsWith('svc-')) return json({ error: 'unauthorized' }, 401)
      if (url.pathname.endsWith('/scores') && method === 'POST') {
        stub.scores.push({ url: url.href, contentType: headers['content-type'], body: JSON.parse(init.body) })
        return new Response(null, { status: 204 })
      }
      if (method === 'GET') return json(stub.lineItems || [])
      if (method === 'POST') {
        const item = { ...JSON.parse(init.body), id: `${issuer}/api/lti/courses/101/line_items/99` }
        stub.lineItems = [...(stub.lineItems || []), item]
        return json(item, 201)
      }
    }
    return json({ error: 'not found' }, 404)
  }
  return stub
}
