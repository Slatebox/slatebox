// A school's answer coming back to /_oauth/google or /_oauth/microsoft (imports/api/common/education.mjs):
// Google's access_not_configured or admin_policy_enforced, Microsoft's "needs admin approval", or a
// Microsoft admin's consent for the whole school. Each goes to the plain /schools page instead of
// Meteor's sign-in, which would only close the window with nothing said. Every other request (a code
// to sign in with, a person who pressed Cancel) goes on to Meteor's oauth package untouched.
// Raw handlers run before Meteor's own, so this sees the request first.
import { WebApp } from 'meteor/webapp'
import { schoolRedirectFor } from '../../imports/api/common/education.mjs'

for (const service of ['google', 'microsoft']) {
  WebApp.rawHandlers.use(`/_oauth/${service}`, (req, res, next) => {
    let to = null
    try {
      const url = new URL(req.url || '/', 'http://local')
      to = schoolRedirectFor(service, Object.fromEntries(url.searchParams))
    } catch {
      to = null
    }
    if (!to || req.method !== 'GET') return next()
    res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' })
    return res.end()
  })
}
