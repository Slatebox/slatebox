// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Where a Microsoft 365 admin's one-time approval lands (graph.mjs adminConsentUrl: Microsoft sends
// them back here with admin_consent=True and their tenant, or an error). Nothing is stored: Microsoft
// keeps the approval, and from then on people in that organization connect without asking. The page
// says what happened, in Slatebox's own words, and runs no script.
import { ADMIN_CONSENT_PATH } from './graph.mjs'

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** The page for Microsoft's answer: { status, title, message }. */
export function adminConsentAnswer(query = {}) {
  if (String(query.admin_consent || '').toLowerCase() === 'true' && typeof query.error !== 'string')
    return { status: 200, ok: true, title: 'Slatebox is approved', message: 'People in your organization can now connect Microsoft in Slatebox and import files from SharePoint and OneDrive. Slatebox reads only the files each person picks in Slatebox or gives a recipe, and changes nothing in Microsoft 365. What is drawn from a file can be seen by everyone who can see that slate, even people who cannot open the file. You can close this window.' }
  if (query.error === 'access_denied') return { status: 200, ok: false, title: 'Not approved', message: 'Slatebox was not approved. Nothing changed. You can close this window.' }
  return { status: 400, ok: false, title: 'Approval didn\'t finish', message: 'Microsoft didn\'t finish the approval. Try the approval link again, or approve Slatebox in Microsoft Entra (Enterprise applications).' }
}

export function adminConsentPage({ title, message, ok }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · Slatebox</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f7f9;color:#1d2330}main{max-width:460px;padding:32px;background:#fff;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.08)}h1{font-size:20px;margin:0 0 8px}p{margin:0}</style>
</head><body><main data-microsoft-admin-consent="${ok ? 'done' : 'failed'}"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></main></body></html>`
}

export function microsoftRoutes() {
  return [{
    method: 'GET',
    path: ADMIN_CONSENT_PATH,
    handler(req, res) {
      const answer = adminConsentAnswer(req.query || {})
      res.statusCode = answer.status
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end(adminConsentPage(answer))
    },
  }]
}
