// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The three web addresses sign-in needs (Express handlers, registered through api.addRoute):
//   GET /oauth/mcp-client.json        Slatebox's Client ID Metadata Document (CIMD)
//   POST /connectors/oauth/start      from the signed-in Slatebox page (its login token in a
//                                     header, never a cookie): only the flow's owner may claim it;
//                                     ties it to this browser with an HttpOnly cookie and answers
//                                     the server's sign-in address for the popup. There is no GET:
//                                     a link to Slatebox can never start someone's sign-in or send
//                                     a browser on to another site.
//   GET /connectors/oauth/callback    where the server sends the popup back: finishes the sign-in
//                                     and tells the walkthrough (BroadcastChannel; it also polls);
//                                     an install begun at the vendor goes on to INSTALLED_PAGE.
//                                     A code with no state at all (Zoom App Marketplace's own Add
//                                     button) is a state-less install (statelessInstall): used once,
//                                     held for this browser (a new HttpOnly cookie), and the window goes
//                                     on to INSTALLED_PAGE, where the person signs in and presses Connect
//   GET /connectors/oauth/install/zoom   the same for Zoom (the listing's Direct Install URL): a 302
//                                     to Zoom's own Allow page, with a state, tied to this browser
//   GET /connectors/oauth/install/slack  Add to Slack from Slack's side (the Marketplace's direct
//                                     install link): the one GET that starts anything, and it starts
//                                     only an install with no owner, tied to this browser's cookie;
//                                     a 302 to Slack's own Allow page. Nobody's account is involved
//                                     until that same browser, signed in, claims it
//   POST /connectors/oauth/again      Try again, from the callback page after a Cancel on the
//                                     provider's page (the login token this browser holds, in a
//                                     header): a new flow for the canceled one's owner, tied to this
//                                     browser, answering the provider's sign-in address
//   GET /connectors/oauth/claim?flow= for the install's own browser (its cookie): which workspace
//                                     the held install is, so the page asks before it claims
//   POST /connectors/oauth/claim      from the signed-in page (its login token in a header, the
//                                     install's cookie): keeps the held install as that person's
// Pages carry no third-party content, a strict Content-Security-Policy with a nonce for their one
// script, no referrer and no caching. Nothing the outside server sent is ever echoed.
import { randomBytes } from 'node:crypto'
import { AGAIN_PATH, CALLBACK_PATH, CLIENT_DOCUMENT_PATH, clientDocument, START_PATH } from './oauth.mjs'
import { INSTALL_LIMITS } from './signin.mjs'
import { adminConsentPage } from './microsoft/routes.mjs'
import { isReturnPath } from './recipes/install-return.mjs'

export const COOKIE_PREFIX = 'sb_agent_signin_'
export const CHANNEL = 'slatebox-agent-sign-in'
export const INSTALL_PATHS = Object.freeze({ slack: '/connectors/oauth/install/slack', zoom: '/connectors/oauth/install/zoom' })
export const CLAIM_PATH = '/connectors/oauth/claim'
const AGAIN_FAILED = 'That didn\'t start. Go back to Integrations and connect again.'
// where an install begun at the vendor finishes, in the app (signed in, or after signing in)
export const INSTALLED_PAGE = Object.freeze({ slack: '/integrations/slack/installed', zoom: '/integrations/zoom/installed' })

/** Cookies from a request header (no dependency; values are opaque base64url). */
export function readCookies(header) {
  const out = {}
  for (const part of String(header || '').split(';')) {
    const at = part.indexOf('=')
    if (at < 1) continue
    const name = part.slice(0, at).trim()
    if (!/^[\w.-]{1,80}$/.test(name)) continue
    try {
      out[name] = decodeURIComponent(part.slice(at + 1).trim())
    } catch {
      // another page's cookie that does not decode is left out
    }
  }
  return out
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

function noStore(res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
}

/** The calm words for a Cancel on the provider's page (provider: Slatebox's own name for it). */
export const canceledMessage = (provider) => `You canceled connecting ${provider || 'this agent'}. Nothing was changed.`

/**
 * The small page the popup shows at the end (or on a refusal). message is always Slatebox's own words.
 * canceled: { again } for a Cancel on the provider's page: Try again (only when again: it restarts the
 * connect here) and Back to Integrations in place of the bare refusal.
 */
export function resultPage({ ok, title, message, flowId = null, code = null, canceled = null }) {
  const nonce = randomBytes(16).toString('base64')
  const payload = JSON.stringify({ type: 'agent-sign-in', ok: Boolean(ok), flowId, code }).replace(/</g, '\\u003c')
  const again = Boolean(canceled?.again && flowId)
  const controls = canceled
    ? `<div class="row">${again ? '<button type="button" id="again" class="primary" data-sign-in-again="">Try again</button>' : ''}<a href="/integrations" data-sign-in-integrations="">Back to Integrations</a></div><p id="note" role="status"></p>`
    : '<button type="button" id="close">Close this window</button>'
  // Try again: the new flow is made for the person this browser is signed in as (its login token, read
  // here, sent in a header as the walkthrough sends it), and this window goes on to the provider.
  const againScript = again
    ? `var t=document.getElementById('again'),n=document.getElementById('note');t.addEventListener('click',function(){t.disabled=true;n.textContent='';var k='';try{k=localStorage.getItem('Meteor.loginToken')||''}catch(e){}
fetch(${JSON.stringify(AGAIN_PATH)},{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','X-Slatebox-Login-Token':k},body:JSON.stringify({flow:m.flowId})}).then(function(r){return r.json().catch(function(){return {}}).then(function(b){if(!r.ok||typeof b.authorizeUrl!=='string')throw b;location.replace(b.authorizeUrl)})}).catch(function(b){t.disabled=false;n.textContent=(b&&typeof b.message==='string'&&b.message)||${JSON.stringify(AGAIN_FAILED)}})});`
    : ''
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · Slatebox</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f7f9;color:#1d2330}main{max-width:420px;padding:32px;background:#fff;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.08)}h1{font-size:20px;margin:0 0 8px}p{margin:0 0 16px}button{font:inherit;padding:8px 16px;border-radius:8px;border:1px solid #c6cbd4;background:#fff;cursor:pointer}.row{display:flex;gap:16px;align-items:center;flex-wrap:wrap}.primary{background:#1d2330;color:#fff;border-color:#1d2330}.primary:disabled{opacity:.6;cursor:default}a{color:#2453c7}#note:empty{display:none}#note{margin:16px 0 0}</style>
</head><body><main data-agent-sign-in="${ok ? 'done' : 'failed'}"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${controls}</main>
<script nonce="${nonce}">
(function(){var m=${payload};try{var c=new BroadcastChannel(${JSON.stringify(CHANNEL)});c.postMessage(m);c.close()}catch(e){}
try{localStorage.setItem(${JSON.stringify(CHANNEL)},JSON.stringify(Object.assign({at:Date.now()},m)))}catch(e){}
var x=document.getElementById('close');if(x)x.addEventListener('click',function(){window.close()});
${againScript}
if(m.ok){setTimeout(function(){window.close()},1200)}})();
</script></body></html>`
  return { html, csp: `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; ${again ? "connect-src 'self'; " : ''}base-uri 'none'; form-action 'none'; frame-ancestors 'none'` }
}

function sendPage(res, status, page) {
  noStore(res)
  res.setHeader('Content-Security-Policy', page.csp)
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.status(status).send(page.html)
}

/**
 * The routes, over a getter for the running sign-in service and this Slatebox's origin.
 * → [{ method, path, handler }] for api.addRoute.
 */
// statelessInstall(code): a code that reached the callback with no state (Zoom's Marketplace Add
// button): → { flowId, binding, kind, claimMinutes } (signin.mjs holdStateless) or throws; none: such a
// callback is refused as before.
// installers: { [kind]: async () => { authorizeUrl, binding, flowId } } (Slack's and Zoom's install()); personFor(req)
// → the signed-in person's id (never a guest's), for the claim.
// connectCallback(query, cookies): Slatebox Cloud Connect's broker on Cloud (connect-hub/broker.mjs callback):
// null for a state that is not a Connect state (every other sign-in goes on as before), else
// { location } (back to the paired server, with a code only) or { status, html }. The vendors' consoles
// keep the one registered callback.
// adminConsent(query): what an administrator who approved Slatebox for a whole organization at the vendor
// is told (Microsoft sends them here with admin_consent and no state: infra/providers/azure.mjs
// azureAdminConsentAnswer). → { status, ok, title, message }. Nothing is signed in and nothing is stored.
export function signInRoutes({ signIn, origin, userFor = async () => null, personFor = userFor, installers = {}, statelessInstall = null, connectCallback = null, adminConsent = null, log = () => {} }) {
  const secure = () => /^https:/.test(origin())
  const cookie = (flowId, value, maxAge) =>
    `${COOKIE_PREFIX}${flowId}=${value}; Path=/connectors/oauth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure() ? '; Secure' : ''}`

  return [
    {
      method: 'GET',
      path: CLIENT_DOCUMENT_PATH,
      handler(req, res) {
        res.setHeader('Cache-Control', 'public, max-age=3600')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.status(200).json(clientDocument(origin()))
      },
    },
    {
      method: 'POST',
      path: START_PATH,
      async handler(req, res) {
        noStore(res)
        try {
          const service = signIn()
          const userId = await userFor(req).catch(() => null)
          const flowId = typeof req.body?.flow === 'string' ? req.body.flow : ''
          const { authorizeUrl, binding } = await service.begin({ flowId, userId })
          res.setHeader('Set-Cookie', cookie(flowId, binding, 600))
          res.status(200).json({ authorizeUrl })
        } catch (error) {
          log({ kind: 'sign_in_start_refused', code: error?.code || 'error' })
          res.status(error?.code === 'signed_out' ? 401 : 400).json({ error: error?.code || 'error', message: error?.code ? error.message : 'Start the sign-in again from Slatebox.' })
        }
      },
    },
    {
      method: 'GET',
      path: CALLBACK_PATH,
      async handler(req, res) {
        if (connectCallback) {
          const brokered = await connectCallback(req.query || {}, readCookies(req.headers?.cookie)).catch(() => ({ page: resultPage({ ok: false, title: 'Sign-in didn\'t finish', message: 'Sign-in didn\'t finish. Try again.' }) }))
          if (brokered) {
            noStore(res)
            log({ kind: 'connect_callback', ok: Boolean(brokered.location) })
            if (brokered.location) {
              res.setHeader('Location', brokered.location)
              return res.status(302).end()
            }
            if (brokered.page) return sendPage(res, 400, brokered.page)
            res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'")
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            return res.status(brokered.status || 400).send(brokered.html)
          }
        }
        const query = req.query || {}
        if (adminConsent && query.state === undefined && query.code === undefined && typeof query.admin_consent === 'string') {
          noStore(res)
          const answer = adminConsent(query)
          log({ kind: 'admin_consent', ok: answer.ok })
          res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          return res.status(answer.status).send(adminConsentPage(answer))
        }
        // No state at all, and a code: an install begun on the vendor's own Marketplace page.
        if (statelessInstall && query.state === undefined && typeof query.code === 'string' && query.error === undefined) {
          noStore(res)
          try {
            const held = await statelessInstall(query.code)
            log({ kind: 'sign_in_callback', ok: true, install: true, stateless: true })
            res.setHeader('Set-Cookie', cookie(held.flowId, held.binding, held.claimMinutes * 60))
            res.setHeader('Location', `${origin()}${INSTALLED_PAGE[held.kind]}?flow=${encodeURIComponent(held.flowId)}`)
            return res.status(302).end()
          } catch (error) {
            const code = typeof error?.code === 'string' ? error.code : 'error'
            log({ kind: 'sign_in_callback', ok: false, code, stateless: true })
            const message = error?.code && error.message ? error.message : 'Sign-in didn\'t finish. Try again.'
            return sendPage(res, 400, resultPage({ ok: false, title: 'Sign-in didn\'t finish', message, code }))
          }
        }
        const cookies = readCookies(req.headers?.cookie)
        let result
        try {
          result = await signIn().finish({ query: req.query || {}, bindingFor: (flowId) => cookies[COOKIE_PREFIX + flowId] || null })
        } catch {
          result = { ok: false, code: 'error', message: 'Sign-in didn\'t finish. Try again.' }
        }
        log({ kind: 'sign_in_callback', ok: result.ok, code: result.code || null, ...(result.install && { install: true }) })
        // An install begun at the vendor: the cookie stays for the claim, and the window goes on to
        // the app's page, which asks the person to sign in (or make an account) and finishes it.
        if (result.ok && result.install) {
          noStore(res)
          // The cookie set at the start lasted the 10 minutes a sign-in may take; the held install
          // may be claimed for INSTALL_LIMITS.claimMinutes from now (time to make an account).
          const binding = cookies[COOKIE_PREFIX + result.flowId]
          if (binding) res.setHeader('Set-Cookie', cookie(result.flowId, binding, INSTALL_LIMITS.claimMinutes * 60))
          const page = INSTALLED_PAGE[result.kind] || INSTALLED_PAGE.slack
          res.setHeader('Location', `${origin()}${page}?flow=${encodeURIComponent(result.flowId)}`)
          return res.status(302).end()
        }
        if (result.flowId) res.setHeader('Set-Cookie', cookie(result.flowId, '', 0))
        // Begun in the recipe install wizard or a chat Connect card (same tab, no window): back there, saying how it went.
        if (isReturnPath(result.returnTo) && /^[a-z]{2,20}$/.test(result.kind || '')) {
          noStore(res)
          res.setHeader('Location', `${origin()}${result.returnTo}&${result.kind}=${result.ok ? 'connected' : result.code === 'cancelled' ? 'cancelled' : 'refused'}`)
          return res.status(302).end()
        }
        if (result.ok) {
          return sendPage(res, 200, resultPage({ ok: true, title: 'Signed in', message: `You're signed in to ${result.host}. You can close this window and go back to your slate.`, flowId: result.flowId }))
        }
        // A Cancel on the provider's page is the person's choice, not a failure: calm words, Try again, Back to Integrations.
        if (result.code === 'cancelled') {
          return sendPage(res, 400, resultPage({ ok: false, title: 'Sign-in was canceled', message: canceledMessage(result.provider), flowId: result.flowId, code: result.code, canceled: { again: Boolean(result.again) } }))
        }
        return sendPage(res, 400, resultPage({ ok: false, title: 'Sign-in didn\'t finish', message: result.message, flowId: result.flowId, code: result.code }))
      },
    },
    {
      method: 'POST',
      path: AGAIN_PATH,
      async handler(req, res) {
        noStore(res)
        try {
          // a person only (a guest connects nothing): the same rule Connect has
          const userId = await personFor(req).catch(() => null)
          const { authorizeUrl, binding, flowId } = await signIn().again({ userId, flowId: typeof req.body?.flow === 'string' ? req.body.flow : '' })
          res.setHeader('Set-Cookie', cookie(flowId, binding, 600))
          log({ kind: 'sign_in_again', ok: true })
          res.status(200).json({ authorizeUrl })
        } catch (error) {
          const code = typeof error?.code === 'string' ? error.code : 'error'
          log({ kind: 'sign_in_again', ok: false, code })
          res.status(code === 'signed_out' ? 401 : 400).json({ error: code, message: error?.code && error.message ? error.message : AGAIN_FAILED })
        }
      },
    },
    ...Object.entries(INSTALL_PATHS).filter(([kind]) => typeof installers[kind] === 'function').map(([kind, path]) => ({
      method: 'GET',
      path,
      async handler(req, res) {
        noStore(res)
        try {
          const { authorizeUrl, binding, flowId } = await installers[kind]()
          res.setHeader('Set-Cookie', cookie(flowId, binding, 600))
          res.setHeader('Location', authorizeUrl)
          log({ kind: 'install_start', vendor: kind })
          return res.status(302).end()
        } catch (error) {
          log({ kind: 'install_start_refused', vendor: kind, code: error?.code || 'error' })
          const message = typeof error?.code === 'string' && error.message ? error.message : 'Adding Slatebox didn\'t start. Try again in a minute.'
          return sendPage(res, 503, resultPage({ ok: false, title: 'Slatebox can\'t be added right now', message }))
        }
      },
    })),
    {
      method: 'GET',
      path: CLAIM_PATH,
      async handler(req, res) {
        noStore(res)
        const flowId = typeof req.query?.flow === 'string' && /^f[A-Za-z0-9_-]{20,64}$/.test(req.query.flow) ? req.query.flow : ''
        try {
          const cookies = readCookies(req.headers?.cookie)
          const out = await signIn().previewInstall({ flowId, binding: cookies[COOKIE_PREFIX + flowId] || null })
          return res.status(200).json(out)
        } catch (error) {
          const code = typeof error?.code === 'string' ? error.code : 'error'
          return res.status(400).json({ error: code, message: error?.code ? error.message : 'That didn\'t finish. Add Slatebox again.' })
        }
      },
    },
    {
      method: 'POST',
      path: CLAIM_PATH,
      async handler(req, res) {
        noStore(res)
        const flowId = typeof req.body?.flow === 'string' && /^f[A-Za-z0-9_-]{20,64}$/.test(req.body.flow) ? req.body.flow : ''
        try {
          const userId = await personFor(req).catch(() => null)
          const cookies = readCookies(req.headers?.cookie)
          const out = await signIn().claimInstall({ flowId, userId, binding: cookies[COOKIE_PREFIX + flowId] || null })
          res.setHeader('Set-Cookie', cookie(flowId, '', 0))
          log({ kind: 'install_claimed' })
          return res.status(200).json(out)
        } catch (error) {
          const code = typeof error?.code === 'string' ? error.code : 'error'
          log({ kind: 'install_claim_refused', code })
          if (flowId && (code === 'used' || code === 'expired')) res.setHeader('Set-Cookie', cookie(flowId, '', 0))
          return res.status(code === 'signed_out' ? 401 : 400).json({ error: code, message: error?.code ? error.message : 'That didn\'t finish. Add Slatebox again.' })
        }
      },
    },
  ]
}
