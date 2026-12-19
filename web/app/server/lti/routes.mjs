// The LTI tool's HTTP routes, as plain (req, res) handlers over the service (service.mjs): meteor.js
// mounts them on WebApp, scripts/lti.test.mjs on a node http server with a stub LMS.
//
//   GET  /lti/jwks                    the tool's public keys (once it has one)
//   GET|POST /lti/login               an LMS starts a launch (OIDC third-party-initiated login)
//   POST /lti/launch                  the LMS posts the id_token; signs in, or offers a new tab
//   GET  /lti/register?t=…            Dynamic Registration: the LMS administrator confirms
//   POST /lti/register                Dynamic Registration: register, then tell the LMS to close
//
// Nothing answers but a 404 until an LMS is registered (or, for /lti/jwks and /lti/register, until
// an administrator made a registration link). Pages may show inside the LMS's frame.
import { randomBytes } from 'node:crypto'
import { LtiError } from './registrations.mjs'
import { STATE_COOKIE } from './launch.mjs'
import { CLOSE_SCRIPT } from './dynamic-registration.mjs'

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export function cookieValue(header, name) {
  for (const part of String(header || '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return undefined
}

/**
 * The state cookie. Over https it is SameSite=None (the launch is a cross-site POST from the LMS)
 * and Partitioned (CHIPS), so it also works inside the LMS's frame where browsers allow that.
 */
export function stateCookie(value, { secure, maxAge = 600 }) {
  const site = secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax'
  return `${STATE_COOKIE}=${value}; Path=/lti; HttpOnly; ${site}; Max-Age=${maxAge}`
}

function page(res, status, { title, body, script }) {
  const nonce = randomBytes(16).toString('base64')
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; ${script ? `script-src 'nonce-${nonce}'; ` : ''}form-action 'self'; base-uri 'none'`,
  })
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:32px auto;max-width:560px;padding:0 16px;color:#1d2a22}h1{font-size:21px}a.b,button{display:inline-block;background:#1f6f4a;color:#fff;border:0;border-radius:8px;padding:10px 16px;font:inherit;text-decoration:none;cursor:pointer}p.s{color:#58645c;font-size:14px}</style></head>
<body>${body}${script ? `<script nonce="${nonce}">${script}</script>` : ''}</body></html>`)
}

const notFound = (res) => {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end('Not found')
}

function problemPage(res, error, log) {
  const known = error instanceof LtiError
  if (!known) log?.(`failed: ${error?.message}`)
  else log?.(`refused (${error.code}): ${error.message}`)
  const status = known ? error.status : 500
  page(res, status >= 400 && status < 600 ? status : 500, {
    title: 'Slatebox could not open',
    body: `<h1>Slatebox could not open</h1><p data-lti-problem="${escapeHtml(known ? error.code : 'failed')}">${escapeHtml(known ? error.message : 'Something went wrong. Open it again from your LMS.')}</p>`,
  })
}

/**
 * Launches a minute from one address, and from everyone in one server process (address-limit.mjs). A launch
 * comes from the student's own browser, so one address is a school: several classes open the same assignment
 * as the lesson starts. A launch is signed by the LMS and a registration link is random, so neither is guessed.
 */
export const LTI_LIMIT = Object.freeze({ name: 'lti', perAddress: 300, busy: 1300, everyone: 5000 })

/**
 * routes({ service, secure(), limited(req) → true when over the limit, log }) → { path: handler }.
 * A handler takes (req, res) with req.body already parsed for form posts.
 */
export function createRoutes({ service, secure, limited = () => false, log }) {
  const params = (req) => ({ ...Object.fromEntries(new URL(req.url, 'http://x').searchParams), ...(req.body && typeof req.body === 'object' ? req.body : {}) })

  async function jwks(req, res) {
    if (req.method !== 'GET') return notFound(res)
    const set = await service.jwks()
    if (!set.keys.length) return notFound(res)
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' })
    return res.end(JSON.stringify(set))
  }

  async function login(req, res) {
    if (!['GET', 'POST'].includes(req.method)) return notFound(res)
    if (!(await service.anyPlatform())) return notFound(res)
    if (limited(req)) return problemPage(res, new LtiError(429, 'too_many', 'Too many launches from one address. Wait a minute.'), log)
    try {
      const started = await service.login(params(req))
      res.writeHead(302, { Location: started.url, 'Cache-Control': 'no-store', 'Set-Cookie': stateCookie(started.cookie, { secure: secure() }) })
      return res.end()
    } catch (error) {
      return problemPage(res, error, log)
    }
  }

  async function launch(req, res) {
    if (req.method !== 'POST') return notFound(res)
    if (!(await service.anyPlatform())) return notFound(res)
    const body = req.body || {}
    const clear = stateCookie('', { secure: secure(), maxAge: 0 })
    try {
      if (body.error) throw new LtiError(400, 'lms_error', `Your LMS stopped the launch: ${String(body.error_description || body.error).slice(0, 200)}`)
      const result = await service.launch({ idToken: body.id_token, state: body.state, cookie: cookieValue(req.headers.cookie, STATE_COOKIE) })
      if (result.kind === 'newTab') {
        return page(res, 200, {
          title: 'Open Slatebox',
          body: `<h1>Open Slatebox in a new tab</h1><p>Your browser keeps Slatebox from signing you in inside this page.</p>
<p><a class="b" href="${escapeHtml(result.url)}" target="_blank" rel="noopener" data-lti-new-tab="">Open Slatebox</a></p>`,
        })
      }
      if (result.kind === 'refused') {
        res.setHeader('Set-Cookie', clear)
        return page(res, 403, { title: 'Not yet', body: `<h1>Not yet</h1><p data-lti-refused="">${escapeHtml(result.message)}</p>` })
      }
      const fragment = new URLSearchParams({ ticket: result.ticket, v: result.verifier, next: result.next })
      res.writeHead(302, { Location: `/lti/done#${fragment}`, 'Cache-Control': 'no-store', 'Set-Cookie': clear })
      return res.end()
    } catch (error) {
      return problemPage(res, error, log)
    }
  }

  async function registerPage(req, res) {
    if (!['GET', 'POST'].includes(req.method)) return notFound(res)
    if (limited(req)) return problemPage(res, new LtiError(429, 'too_many', 'Too many tries from one address. Wait a minute.'), log)
    const input = params(req)
    const fields = { token: input.t, openidConfiguration: input.openid_configuration, registrationToken: input.registration_token }
    // a link nobody made, or one spent or expired, gets no page: /lti/register is a 404 until then
    if (!fields.token || (req.method === 'GET' && !fields.openidConfiguration && !(await service.registrationLinkOpen(fields.token)))) return notFound(res)
    try {
      if (req.method === 'GET') {
        if (!fields.openidConfiguration) {
          return page(res, 200, {
            title: 'Register Slatebox',
            body: '<h1>Register Slatebox in your LMS</h1><p>Paste this page\'s address into your LMS where it asks for a tool\'s registration URL (LTI Advantage Dynamic Registration). Your LMS opens it and finishes the setup.</p>',
          })
        }
        const preview = await service.registrationPreview(fields)
        const hidden = Object.entries({ t: fields.token, openid_configuration: fields.openidConfiguration, registration_token: fields.registrationToken || '' })
          .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`).join('')
        return page(res, 200, {
          title: 'Register Slatebox',
          body: `<h1>Add Slatebox to ${escapeHtml(preview.product || preview.issuer)}</h1>
<p>Slatebox asks your LMS for: sign-in of teachers and students when they open Slatebox, adding Slatebox links to courses, the class list, and sending grades.</p>
<form method="post" action="/lti/register">${hidden}<button type="submit" data-lti-register="">Register Slatebox</button></form>
<p class="s">Issuer: ${escapeHtml(preview.issuer)}</p>`,
        })
      }
      const done = await service.registrationFinish(fields)
      return page(res, 200, {
        title: 'Slatebox is registered',
        body: `<h1>Slatebox is registered</h1><p data-lti-registered="${escapeHtml(done.platformId)}">${escapeHtml(done.name)} can now open Slatebox. You can close this window.</p>`,
        script: CLOSE_SCRIPT,
      })
    } catch (error) {
      return problemPage(res, error, log)
    }
  }

  return { '/lti/jwks': jwks, '/lti/login': login, '/lti/launch': launch, '/lti/register': registerPage }
}
