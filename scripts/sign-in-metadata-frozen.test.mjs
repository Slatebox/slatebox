// What the sign-in says of itself in public stays as it is while the directories review the MCP server (2026-12-28): the
// documents an app reads before anybody signs in, as the server sends them, on the open source registry and on the full
// Cloud one. The hashes were recorded on 2.88's line before team:invites. An access that waits (HELD_SCOPES, server/api-token-core.mjs) works for whoever
// asks for it and is named in none of them. When the review closes, HELD_SCOPES is emptied and these are recorded again,
// with the held tools (scripts/held-tools.mjs).
import './enterprise-resolve.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { enterpriseActions } from './advertised-surface.mjs'

const express = createRequire(new URL('../web/app/package.json', import.meta.url))('express')
const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { mountOAuth } = await import('../web/app/server/oauth/routes.mjs')
const { oauthUrls } = await import('../web/app/server/oauth/core.mjs')
const { API_TOKEN_SCOPES, HELD_SCOPES } = await import('../web/app/server/api-token-core.mjs')

const RECORDED = {
  'open source': {
    '/.well-known/oauth-protected-resource': '381cd3fc3c7b384633fe7a53593d8609c57124ddd4667a81efdfa99b21b57451',
    '/.well-known/oauth-protected-resource/mcp': '381cd3fc3c7b384633fe7a53593d8609c57124ddd4667a81efdfa99b21b57451',
    '/.well-known/oauth-protected-resource/mcp?tools=all': '7beaea522f1e3d945e5b31990b9486ff63ed191e3f130795851757cc18f5e501',
    '/.well-known/oauth-protected-resource/mcp/apps': 'efa7e683c7e365216a8d810af95046724357632dc3390807a302629c514501a4',
    '/.well-known/oauth-authorization-server': '42de00d579492e392ea13a36b096ca43365a756459f5d6c72b5ab889c2731482',
  },
  'Cloud': {
    '/.well-known/oauth-protected-resource': '136a8b7771031fd630d8ecff8677f6950869540aa9f6e2e3b11c99f737119979',
    '/.well-known/oauth-protected-resource/mcp': '136a8b7771031fd630d8ecff8677f6950869540aa9f6e2e3b11c99f737119979',
    '/.well-known/oauth-protected-resource/mcp?tools=all': 'ffb4db80271fa0a8e24cf44b6026daaf47182e8b137d5ff059f17093b2dcdcf0',
    '/.well-known/oauth-protected-resource/mcp/apps': 'efa7e683c7e365216a8d810af95046724357632dc3390807a302629c514501a4',
    '/.well-known/oauth-authorization-server': '343e8dcd812d193a73e57583cc32272d0037c551d14b5b658623e7d7d8af54d1',
  },
}
const EVERY = { infographics: true, rooms: true, microsoftImport: true, design: true, photoLinks: true }
const none = () => (_req, res) => res.status(404).end()

for (const [edition, extraActions] of [['open source', []], ['Cloud', enterpriseActions('cloud')]]) {
  test(`the sign-in's public documents are as recorded: ${edition}`, async (t) => {
    const registry = createAppRegistry({ extraActions, ...EVERY })
    const app = express()
    const handlers = { authorizationHandler: none, tokenHandler: none, revocationHandler: none, clientRegistrationHandler: none, metadataHandler: (document) => (_req, res) => res.json(document) }
    mountOAuth(app, { express, handlers, core: { provider: {}, urls: oauthUrls('https://slates.example') }, rateLimit: false, scopes: registry.neededScopes() })
    const server = app.listen(0)
    t.after(() => server.close())
    await new Promise((resolve) => { server.once('listening', resolve) })
    const now = {}
    for (const path of Object.keys(RECORDED[edition])) {
      const text = await (await fetch(`http://127.0.0.1:${server.address().port}${path}`)).text()
      for (const scope of HELD_SCOPES) assert.ok(!text.includes(scope), `${path} names ${scope}`)
      now[path] = createHash('sha256').update(text).digest('hex')
    }
    assert.deepEqual(now, RECORDED[edition])
    // what waits is still an access this server gives
    for (const scope of HELD_SCOPES) assert.ok(API_TOKEN_SCOPES.includes(scope) && registry.neededScopes().includes(scope), scope)
  })
}
