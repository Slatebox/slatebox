import { isApiSignatureValid } from './methods/auth'
import { createApiLoginLink } from './methods/users'
/* eslint-disable no-console */
/* eslint-disable no-underscore-dangle */
import { Meteor } from 'meteor/meteor'
import app from './expressApp'
import { storedFileBase } from './common/fileStore'
import { SHARE_IMAGE_FIELDS } from './common/share-image.mjs'
import { checkCopies } from './learn/check-copy-meteor.js'
import {
  APILinks,
  Slates,
} from '../imports/api/common/models'
import { deckGivenOut, publishedDeckOf } from './methods/presentations'
import { mountActions } from './actions/mount'
import { mountRepoMaps } from './repo-map/meteor'
import { mountSharedLinks } from './shared-links/meteor'
import { mountMcp } from './mcp/meteor'
import { mountOAuth } from './oauth/meteor'
import { mountLicenses } from './licenses/meteor'
import { mountCredentials } from './credentials/meteor'
import { mountAppLinks } from './mobile/app-links.mjs'
import { mountMobileDiscovery } from './mobile/discovery-meteor'
import { mountDomainChallenges } from './mcp/domain-challenge.mjs'
import { mountAgentDiscovery } from './mcp/agent-discovery.mjs'
import { mountMarketingRedirects } from './seo/marketing-redirects.mjs'
import { llmsLibrary, mountSeo } from './seo/meteor'
import { madeWith } from './made-with/meteor'
import { MADE_WITH_STRIP_PX, MADE_WITH_STRIP_STYLE, madeWithStripHtml, reportStripHtml } from '../imports/api/common/made-with.mjs'
import { slateReportsHere } from '../imports/api/common/slate-reports/offer.mjs'
import { mountScimRoutes } from './scim/meteor'
import { sameTime } from './actions/same-time.mjs'
// X-Robots-Tag: noindex on app pages that are not content, and a 404 (with a noindex tag) for an address no client
// route serves, set as the app's page is sent (server/seo/noindex-routes.mjs).
import './seo/noindex-meteor'

// /.well-known/apple-app-site-association and assetlinks.json: links and sign-ins for the Slatebox
// viewer app (settings.mobile), 404 JSON until it is set up; ahead of the app's page.
mountAppLinks(app, { settings: () => Meteor.settings })
// /.well-known/slatebox and /mobile: how the phone app finds this server and recognizes it again
// (its own install key), and the page a QR code opens; ahead of the app's page.
mountMobileDiscovery(app)
// /.well-known/openai-apps-challenge: the domain check of ChatGPT's plugin review
// (settings.mcp.domainChallenges.openai), 404 JSON until it is set; ahead of the app's page. The same for
// /.well-known/muse-challenge/<token>, Meta's Muse connector portal (domainChallenges.muse).
mountDomainChallenges(app, { settings: () => Meteor.settings })
// /llms.txt and /.well-known/mcp(.json): this server's MCP endpoint and API for an agent that lands
// here, at this server's own address; ahead of the app's page (which answered them with HTML).
// Its Library section lists the library's crawlable items (seo/library-crawl.mjs).
mountAgentDiscovery(app, { origin: () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl(), library: llmsLibrary })
// /robots.txt, /sitemap.xml and /library/index.json: the public library for crawlers and agents, and IndexNow's key file
// where IndexNow is on (server/seo); ahead of the app's page, which answered them with HTML.
mountSeo(app)
// /plans, /pricing, /about and the other marketing addresses: on Cloud a 301 to the slatebox.com page that answers
// them (the app's page answered 200 with "This page isn't here": soft 404s in Search Console); none on self-host.
mountMarketingRedirects(app, { settings: () => Meteor.settings })
// /map: a public GitHub repository as a map anyone can open, with no account (server/repo-map); ahead of the app's page.
mountRepoMaps(app)
// /s/<id>: a slate somebody shared with a link anyone can open, its page and files (server/shared-links); ahead of the app's page.
mountSharedLinks(app)
// Every /api/v1 route, its OpenAPI document and the matching Meteor methods come from the
// action registry (server/actions).
mountActions(app)
// /scim/v2: each team's identity provider adds, changes and turns off its people (server/scim)
mountScimRoutes(app)
mountMcp(app) // POST /mcp: the hosted MCP endpoint (exec, describe and one typed tool per client method)
mountOAuth(app) // /oauth/* and /.well-known/oauth-*: how an MCP app signs a person in to /mcp
mountLicenses(app) // POST /licenses/key: Slatebox Cloud's enterprise keys for self-hosted servers (Cloud only)
// Certificates (Open Badges 3.0): /credentials/<id>, its Open Badges 2.0 copy, the revocation status lists,
// POST /verify/credential and, on a self-hosted server, /.well-known/did.json (server/credentials)
mountCredentials(app)

if (Meteor.settings.public.env === 'selfhost') {
  app.get('/embed/:shareId', async (request, response) => {
    const began = performance.now()
    response.set('Cache-Control', 'no-store, no-transform')
    response.set('Referrer-Policy', 'no-referrer')
    response.set('X-Content-Type-Options', 'nosniff')
    const { shareId } = request.params
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) return response.sendStatus(404)
    // the deck /present/<shareId> plays (publishedDeckOf), never an arbitrary published row
    const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } })
    const presentation = slate ? await deckGivenOut(await publishedDeckOf(slate)) : null
    if (!presentation?.imageUrl) {
      await sameTime(began)
      return response.sendStatus(404)
    }
    let image
    try {
      // The board's image is one of this instance's stored files (fileStore.js).
      image = new URL(presentation.imageUrl)
      const assets = new URL(`${storedFileBase()}/`)
      if (image.origin !== assets.origin || !image.pathname.startsWith(assets.pathname) ||
        image.username || image.password || !/\/present_[A-Za-z0-9_-]+\.png$/.test(image.pathname)) {
        return response.sendStatus(404)
      }
    } catch {
      return response.sendStatus(404)
    }
    response.set('Content-Security-Policy', `default-src 'none'; img-src ${image.origin}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`)
    const src = image.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
    // "Made with Slatebox" (made-with.mjs) in a strip under the picture, once this server's administrator turned it on.
    const mark = (await madeWith.status().catch(() => ({ enabled: false }))).enabled
    const report = slateReportsHere() && Boolean(slate.userId)
    const strip = mark || report
    const height = strip ? `calc(100vh - ${MADE_WITH_STRIP_PX}px)` : '100vh'
    return response.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Slatebox board</title><style>body{margin:0}img{display:block;width:100vw;height:${height};object-fit:contain}${strip ? MADE_WITH_STRIP_STYLE : ''}</style><img alt="Published Slatebox board" src="${src}">${mark ? madeWithStripHtml('embed') : ''}${report ? reportStripHtml(shareId, { alone: !mark }) : ''}</html>`)
  })
}

app.get('/slates/createOrDisplay', async (req, res) => {
  const { bearer, dateString, userId, promptHash, prompt } = req.query
  res.setHeader('content-type', 'application/json')
  if (bearer && dateString) {
    const auth = await isApiSignatureValid({ bearer, dateString })
    if (auth) {
      // check for potential APILinks where this promptHash already exists
      const named = [userId, promptHash].every((value) => typeof value === 'string' && value)
      const existingLinks = named ? await APILinks.find({
        userId,
        promptHash,
      }).fetchAsync() : []
      const existingLink =
        existingLinks.length > 1
          ? existingLinks.find((l) => l.imageUrl !== null)
          : existingLinks[0]
      // console.log(
      //   'getting existing',
      //   existingLink,
      //   userId,
      //   promptHash,
      //   prompt,
      //   !!existingLink
      // )
      // the slate's picture as anyone is given it; without one, the page the token opens takes it anew
      const pictured = existingLink?.imageUrl && await Slates.findOneAsync({ shareId: existingLink.slateShareId }, { fields: { options: 1, ...SHARE_IMAGE_FIELDS } })
      const imageUrl = pictured && (await checkCopies.start(pictured)).options.staticImage
      if (imageUrl) {
        res.writeHead(200)
        res.write(JSON.stringify({ imageUrl }))
      } else {
        const token = await createApiLoginLink({ userId, promptHash, prompt })
        // console.log('got token', token)
        res.writeHead(200)
        res.write(JSON.stringify({ token }))
      }
    } else {
      // no access
      res.writeHead(504)
      res.write(JSON.stringify({ unauthorized: true }))
    }
  } else {
    res.writeHead(504)
    res.write(JSON.stringify({ unauthorized: true }))
  }
  res.end()
})
