import { randomBytes } from 'node:crypto'
import { CODE } from './unsubscribe-code.mjs'

const PATH = new RegExp(`^/(${CODE})/?(?:\\?.*)?$`)

// An activated navigation is the click. Older clients lacking Fetch Metadata finish in
// a visible tab by POST. Plain link checks, prefetches and prerenders do not opt out.
export function unsubscribeHandler(unsubscribe) {
  return async (req, res) => {
    const code = PATH.exec(req.url)?.[1]
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    if (!code || !['GET', 'POST'].includes(req.method)) { res.statusCode = 404; return res.end() }
    const headers = req.headers || {}
    const clicked = headers['sec-fetch-user'] === '?1' && headers['sec-fetch-mode'] === 'navigate' &&
      headers['sec-fetch-dest'] === 'document' && !/prefetch|prerender/i.test([headers.purpose, headers['sec-purpose']].join(' '))
    const nonce = randomBytes(18).toString('base64')
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'`)
    const page = (title, body) => res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title} · Slatebox</title><body style="margin:0;background:#f4f3ec;color:#174d40;font:17px/1.55 Arial,sans-serif">
      <main style="margin:12vh auto;max-width:430px;padding:28px">
      <strong>Slatebox</strong> · <i>Visualize everything</i>
      <h1 style="font:36px/1.15 Georgia,serif">${title}</h1>${body}
      </main></body></html>`)
    const form = '<form method="post"><button style="font:inherit;padding:12px 20px;background:#174d40;color:white;border:0;border-radius:28px">Unsubscribe from tips</button></form>'
    if (req.method === 'POST' || clicked) {
      let ours
      try { ours = await unsubscribe(code) } catch {
        res.statusCode = 503
        return page('We couldn’t unsubscribe you.', '<p>Please try again.</p>' + form)
      }
      // a link changed on its way: said the same whoever it was for
      if (ours === false) {
        res.statusCode = 404
        return page('This link doesn’t work.', '<p>Please use the unsubscribe link in the email again, or turn tips off on your profile page in Slatebox.</p>')
      }
      return page('You’re unsubscribed.', '<p>You won’t receive more Slatebox tips. Account and security emails stay on.</p>')
    }
    return page('Unsubscribing…', form + `<script nonce="${nonce}">
      const form = document.forms[0]
      form.hidden = true
      function finish() {
        if (document.visibilityState !== 'visible' || document.prerendering) return
        document.removeEventListener('visibilitychange', finish)
        document.removeEventListener('prerenderingchange', finish)
        form.submit()
      }
      document.addEventListener('visibilitychange', finish)
      document.addEventListener('prerenderingchange', finish)
      finish()
    </script>`)
  }
}
