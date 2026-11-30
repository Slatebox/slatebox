// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The install's two addresses for connecting a vendor account through Slatebox Cloud Connect
// (broker-client.mjs), registered through api.addRoute on a self-hosted install:
//   POST /connectors/connect/start    from the signed-in page (its login token in a header, never a
//                                     cookie): ties the flow to this browser with an HttpOnly cookie
//                                     and answers the address to open (Cloud's consent page)
//   GET  /connectors/connect/return   where Cloud sends the browser back: ?handoff=…&installState=…
//                                     (a code, never a token); finishes and tells the page
// Both answer 404 unless Connect's broker is on for this server.
import { readCookies, resultPage } from '../routes.mjs'

export const CONNECT_START_PATH = '/connectors/connect/start'
export const CONNECT_RETURN_PATH = '/connectors/connect/return'
const COOKIE = 'sb_connect_bind_'

const noStore = (res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
}
const page = (res, status, built) => {
  noStore(res)
  res.setHeader('Content-Security-Policy', built.csp)
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.status(status).send(built.html)
}

/** @param {{ broker: () => object|null, on: () => Promise<boolean>, userFor: (req) => Promise<string|null> }} deps */
export function connectInstallRoutes({ broker, on, userFor, log = () => {} }) {
  return [
    {
      method: 'POST',
      path: CONNECT_START_PATH,
      async handler(req, res) {
        noStore(res)
        if (!(await on().catch(() => false)) || !broker()) return res.status(404).json({ error: 'not_found' })
        try {
          const userId = await userFor(req).catch(() => null)
          if (!userId) return res.status(401).json({ error: 'signed_out', message: 'Sign in first.' })
          const { vendor, resource } = req.body || {}
          const out = await broker().start({ userId, vendor, resource, returnPath: CONNECT_RETURN_PATH })
          res.setHeader('Set-Cookie', `${COOKIE}${out.installState}=${out.binding}; Max-Age=600; Path=${CONNECT_RETURN_PATH}; HttpOnly; Secure; SameSite=Lax`)
          log({ kind: 'connect_start', ok: true })
          return res.status(200).json({ authorizeUrl: out.authorizeUrl })
        } catch (error) {
          log({ kind: 'connect_start', ok: false, code: error?.code || 'error' })
          return res.status(400).json({ error: error?.code || 'error', message: error?.code ? error.message : 'Start again from Slatebox.' })
        }
      },
    },
    {
      method: 'GET',
      path: CONNECT_RETURN_PATH,
      async handler(req, res) {
        if (!(await on().catch(() => false)) || !broker()) return res.status(404).end()
        const query = req.query || {}
        const installState = typeof query.installState === 'string' ? query.installState : ''
        const binding = readCookies(req.headers?.cookie)[COOKIE + installState] || null
        if (installState) res.setHeader('Set-Cookie', `${COOKIE}${installState}=; Max-Age=0; Path=${CONNECT_RETURN_PATH}; HttpOnly; Secure; SameSite=Lax`)
        try {
          await broker().finish({ handoff: query.handoff, installState, binding, connectError: query.connectError })
          log({ kind: 'connect_return', ok: true })
          return page(res, 200, resultPage({ ok: true, title: 'Connected', message: 'Connected through Slatebox Cloud. You can close this window and go back to Slatebox.' }))
        } catch (error) {
          log({ kind: 'connect_return', ok: false, code: error?.code || 'error' })
          return page(res, 400, resultPage({ ok: false, title: 'Connecting didn\'t finish', message: error?.code ? error.message : 'Connecting didn\'t finish. Try again.', code: error?.code || null }))
        }
      },
    },
  ]
}
