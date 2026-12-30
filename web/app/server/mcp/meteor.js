// The Meteor side of the hosted MCP endpoint: the pinned MCP SDK (loaded the way sdk-chat.cjs
// loads its pinned packages, since Meteor's loader does not resolve export subpaths), the
// registry and exec manifest from the action mount, and the token check every route uses.
import express from 'express'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import apiTokenService from '../api-token-auth.mjs'
import { principalFromToken } from '../actions/principal.mjs'
// the slatebox-mcp release this server matches (scripts/release.mjs moves it with packages/slatebox-mcp/package.json)
import mcpRelease from './mcp-release.json'
import { listedManifest, renderExecTool } from '../actions/client-render.mjs'
import { deps, exec, registry } from '../actions/mount'
import { drawnSlate } from '../actions/slate-view.mjs'
import { slateViewModel } from './slate-view.mjs'
import { mountMcp as mount } from './endpoint.mjs'
import { linkToolsOn } from '../../imports/api/common/shared-links/flag.mjs'
import { oauth } from '../oauth/meteor'
import { GOOGLE_SCOPES } from '../oauth/core.mjs'
import { SlateApiTokens } from '../../imports/api/common/models'
import { sanitizeClientName } from '../presence/agentPresence.mjs'
import { createSlateSight, readerOf } from './slate-sight.mjs'
import { agentUsage, lastClientOf } from '../agent-reach/usage-meteor'
import { createShareOffers } from './share-offers.mjs'
import { growthStep } from '../growth/meteor'
import { checkCopies } from '../learn/check-copy-meteor.js'

// The agent's team offer, once per slate per account (share-offers.mjs), kept on every install; the growth funnel's
// agent-slate-share-offered counted beside it (Cloud only: growthStep counts nothing elsewhere), its kind whether the
// agent could make the invite itself (slates:share) or pointed to Share.
const shareOfferRows = new Mongo.Collection('agentShareOffers').rawCollection()
const shareOffers = createShareOffers({
  rows: shareOfferRows,
  onOffered: ({ userId, canShare }) => growthStep(userId, 'agent-slate-share-offered', canShare === false ? 'share' : 'invite'),
})
// its TTL index is declared in server/indexes/sweeps.mjs (made once per build, never per server start)

const load = createRequire(
  typeof __meteor_bootstrap__ === 'undefined'
    ? join(process.cwd(), 'package.json')
    : join(__meteor_bootstrap__.serverDir, 'npm', 'package.json')
)

export function mountMcp(app) {
  const sdk = {
    Server: load('@modelcontextprotocol/sdk/server/index.js').Server,
    StreamableHTTPServerTransport: load('@modelcontextprotocol/sdk/server/streamableHttp.js').StreamableHTTPServerTransport,
    ...(({
      ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema, GetPromptRequestSchema,
      ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema, McpError,
    }) => ({
      ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema, GetPromptRequestSchema,
      ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema, McpError,
    }))(load('@modelcontextprotocol/sdk/types.js')),
  }
  mount(app, {
    express,
    sdk,
    registry,
    // what describe and the typed tools list: the methods this server has turned on (an action turned off, such as
    // infographics.* while SLATEBOX_INFOGRAPHICS is off, is not offered; a script that calls it hears its refusal)
    manifest: listedManifest(exec.manifest, registry.turnedOn),
    tools: renderExecTool(listedManifest(exec.manifest, registry.turnedOn)),
    // A personal token, or a connected app's token issued for this endpoint (server/oauth).
    authenticate: async (req) => principalFromToken(await apiTokenService.authenticateApiRequest(req, { audience: oauth.urls.resource, waiting: true })),
    resourceMetadata: oauth.urls.resourceMetadata,
    // POST /mcp/apps, the directory profile (directory.mjs): typed slate tools only, for the Claude
    // and ChatGPT directories. A connected app's token for it, or for /mcp (a client that found
    // /mcp's metadata first), or a personal token; its own metadata names /mcp/apps.
    directory: {
      authenticate: async (req) =>
        principalFromToken(await apiTokenService.authenticateApiRequest(req, { audience: [oauth.urls.directoryResource, oauth.urls.resource], waiting: true })),
      resourceMetadata: oauth.urls.directoryResourceMetadata,
    },
    // POST /mcp/google, for Google's products (google.mjs), while settings.mcp.google.enabled: a token for it, or for
    // /mcp (Gemini Enterprise names no resource unless its administrator adds one), or a personal token.
    google: oauth.google
      ? {
          authenticate: async (req) =>
            principalFromToken(await apiTokenService.authenticateApiRequest(req, { audience: [oauth.urls.googleResource, oauth.urls.resource] })),
          resourceMetadata: oauth.urls.googleResourceMetadata,
          challengeScopes: GOOGLE_SCOPES,
        }
      : null,
    appOrigin: Meteor.settings.public?.baseUrl || Meteor.absoluteUrl(),
    // serverInfo.version (initialize and the server card): the slatebox-mcp release, as the stdio package says it
    // (directories show it as the server's version; it was the contract's "1.0")
    version: mcpRelease.version,
    // The one option, SLATEBOX_MCP_TYPED_TOOLS: core (the default, about ten typed tools), all or off (exec and
    // describe only), read by the endpoint (an unknown value is core). A connection may ask with /mcp?tools=.
    // exec and describe are always listed, and every typed tool answers tools/call in every state.
    typedTools: process.env.SLATEBOX_MCP_TYPED_TOOLS,
    // The link tools, listed (settings.mcp.linkTools or SLATEBOX_LINK_TOOLS=1): off unless a server says so.
    linkTools: linkToolsOn(process.env, Meteor.settings),
    // GET /mcp/view: show_slate's view refreshes with its token; the account's read of the slate
    // is checked again on every refresh (the rule every token read takes).
    views: {
      views: deps.slateViews,
      readSlate: async (userId, shareId) => {
        const { slate, authorized, access } = await deps.authorizeTokenForSlate({ _id: null, userId, name: null }, shareId, false)
        return authorized ? checkCopies.forReader(slate, access) : null
      },
      draw: (slate) => slateViewModel(drawnSlate(slate)),
    },
    // The client's own name, cleaned, for the label of its agent on the canvas.
    // Clients on the 2026-07-28 protocol name themselves on every request: the token is written
    // only when the name changes.
    // Connections and tool calls per client, counts only (agent-reach), for Admin › Overview.
    usage: agentUsage,
    lastClientOf,
    shareOffers,
    // an agent sees the slate it drew, as a person will open it
    sight: createSlateSight({ read: readerOf(deps) }),
    recordClient: (principal, name) => {
      const cleaned = sanitizeClientName(name)
      return SlateApiTokens.updateAsync(
        { _id: principal.tokenId, userId: principal.userId, lastClient: cleaned ? { $ne: cleaned } : { $exists: true } },
        cleaned ? { $set: { lastClient: cleaned } } : { $unset: { lastClient: '' } }
      )
    },
  })
}
