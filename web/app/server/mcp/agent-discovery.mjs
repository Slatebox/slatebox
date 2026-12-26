// Where an agent that lands on this server's address finds its way in:
//
//   /llms.txt                       plain text: this server's MCP endpoint, API, OpenAPI document and
//                                    where the documentation for agents is (https://llmstxt.org/)
//   /.well-known/mcp, mcp.json      JSON: the same, as a server card in the MCP registry's server.json
//                                    shape (name, remotes, packages), plus where the API is, and
//                                    `install`: the one-click links and setup lines for Cursor, VS Code,
//                                    Claude Code, Claude, ChatGPT and the local package
//                                    (imports/api/common/mcp-install-links.mjs), for the site and docs to reuse
//
// Until 2026-11-30 these paths answered 200 with the app's HTML page, which an agent reads as a
// broken file. Every address is this server's own (its baseUrl or ROOT_URL), so a self-hosted
// Slatebox describes itself, never Slatebox Cloud. Nothing here is secret. /llms.txt also lists the
// library's crawlable items when the mount is given a `library` reader (seo/library-crawl.mjs
// llmsLibrarySection); every other answer reads nothing from the database.
//
// MIT, runs without Meteor (scripts/agent-discovery.test.mjs); server/apiHooks.js mounts it.

export const AGENT_DISCOVERY_PATHS = Object.freeze({
  llms: '/llms.txt',
  card: '/.well-known/mcp',
  cardJson: '/.well-known/mcp.json',
})

import { SLATEBOX_DESCRIPTION_SHORT } from '../../imports/api/common/slatebox-description.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { CLAUDE_CONNECTOR_DIRECTORY, isSlateboxCloud, mcpInstallLinks } from '../../imports/api/common/mcp-install-links.mjs'

// The core typed tools tools/list names by default, past exec and describe: the manifest's core tools
// (packages/slatebox-mcp/generated/exec-tool.json, `core: true`), in its order. Written out here so this module reads
// nothing at runtime; scripts/agent-discovery.test.mjs fails when the manifest's core list changes and this does not
// (2026-12-16: /llms.txt still said "about ten" after the README was corrected to eleven).
export const CORE_TOOLS = Object.freeze(['list_components', 'start_course_build', 'show_course', 'create_presentation', 'search_icons', 'edit_slate', 'create_slate', 'get_slate', 'import_mermaid', 'list_slates', 'show_slate'])
const CORE_TOOLS_SAID = `these ${CORE_TOOLS.length === 11 ? 'eleven' : CORE_TOOLS.length} core typed tools are listed: ${CORE_TOOLS.slice(0, -1).join(', ')} and ${CORE_TOOLS.at(-1)}`

const clean = (origin) => String(origin || '').trim().replace(/\/+$/, '')

/** The addresses an agent needs, for a server at `origin`. */
export function agentAddresses(origin) {
  const base = clean(origin)
  return {
    origin: base,
    mcp: `${base}/mcp`,
    api: `${base}/api/v1`,
    openapi: `${base}/api/v1/openapi.json`,
    oauth: `${base}/.well-known/oauth-authorization-server`,
    tokens: `${base}/profile?tab=developer`,
  }
}

// Said only where 3D is on (solids/flag.mjs): methods of the client, which no tool list names.
const solidsLine = (a) => `- 3D: slates.applyOperations gives notes a thickness, holes (solid) and the slate a real size (space3d); solids.check says what is wrong, solids.picture answers a PNG and solids.export a STEP, DXF, SVG, 3MF, STL, GLB, OBJ or USDZ file, at an address that lasts 15 minutes; presentations.setLift puts a presentation in 3D. Call them through exec, the HTTP API or the command line: they are methods, not listed tools. ${a.origin}/canvas/<shareId>?view=3d opens a slate in 3D. Flat parts. No bends, no toolpaths. Words are not in files yet. https://docs.slatebox.com/Developers/SlateboxAPI/3d.md`

/** /llms.txt for this server. `library`: the Library section (seo/library-crawl.mjs llmsLibrarySection), appended. `solids`: 3D is on here. */
export function llmsText(origin, { library = '', solids = false } = {}) {
  const a = agentAddresses(origin)
  return [
    `# Slatebox at ${new URL(a.origin).host}`,
    '',
    '> The Slatebox app: a free, open-source (MIT) canvas where people and agents draw, sort and present together. This file says how an agent connects to this server.',
    '',
    `- MCP server: ${a.mcp} (Streamable HTTP; OAuth, or a personal token as a Bearer header). Tools: exec runs a short JavaScript or TypeScript script against the typed slatebox client on this server and reaches every method; describe lists the methods. Beside them, by default, ${CORE_TOOLS_SAID}; every other typed tool answers by name, and ${a.mcp}?tools=all lists them all.`,
    // Slatebox Cloud's connector is in Claude's connector directory (2026-12-16); a self-hosted server is in no directory.
    ...(isSlateboxCloud(a.mcp) ? [`- Claude: add the Slatebox connector from Claude's connector directory (Settings, then Connectors): ${CLAUDE_CONNECTOR_DIRECTORY}. It connects to ${a.origin}/mcp/apps, the slate tools; for every tool, add ${a.mcp} as a custom connector instead.`] : []),
    `- HTTP API: ${a.api}, described by ${a.openapi}. POST ${a.api}/exec runs the same scripts as the MCP exec tool.`,
    `- Command line: npx slatebox exec --remote --base-url ${a.origin} -e 'return await slatebox.slates.list({})' (npm package slatebox), with SLATEBOX_API_TOKEN set.`,
    ...(solids ? [solidsLine(a)] : []),
    `- Tokens: ${a.tokens} (Profile, then Developer access).`,
    '- Documentation for agents: https://docs.slatebox.com/llms.txt',
    '- About Slatebox: https://slatebox.com/llms.txt',
    '',
    ...(library ? [String(library).trimEnd(), ''] : []),
  ].join('\n')
}

/** The server card for /.well-known/mcp and /.well-known/mcp.json. */
export function serverCard(origin) {
  const a = agentAddresses(origin)
  return {
    name: 'com.slatebox/slatebox',
    title: 'Slatebox',
    // the same one line as server.json and the site's card (imports/api/common/slatebox-description.mjs)
    description: SLATEBOX_DESCRIPTION_SHORT,
    websiteUrl: 'https://slatebox.com',
    repository: { url: 'https://github.com/Slatebox/slatebox', source: 'github', subfolder: 'packages/slatebox-mcp' },
    remotes: [{ type: 'streamable-http', url: a.mcp }],
    packages: [{ registryType: 'npm', registryBaseUrl: 'https://registry.npmjs.org', identifier: 'slatebox-mcp', transport: { type: 'stdio' } }],
    api: { baseUrl: a.api, openapi: a.openapi, oauth: a.oauth },
    install: mcpInstallLinks(a.origin),
  }
}

// origin() is read on each request (the settings can be read before Meteor has its ROOT_URL).
// The MCP server card (server/mcp/endpoint.mjs SERVER_CARD_PATH) sits below /.well-known/mcp: that one path goes on to
// its own route (mountMcp, mounted after this), every other path below these answers 404 JSON.
export const MCP_SERVER_CARD_FILE = '/.well-known/mcp/server-card.json'

export function mountAgentDiscovery(app, { origin, library = null, solids = solidsHere }) {
  const only = (send) => (req, res, next) => {
    if (req.path !== '/' && req.baseUrl + req.path === MCP_SERVER_CARD_FILE) return next()
    if (req.path !== '/') {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(404).json({ error: 'not_found', error_description: 'There is nothing here.' })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD')
      return res.status(405).json({ error: 'method_not_allowed', error_description: 'Use GET.' })
    }
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    return send(res, origin())
  }
  // the Library section, when it can be read; without it /llms.txt still answers (the library is a bonus, not a gate)
  const librarySection = async (at) => {
    if (typeof library !== 'function') return ''
    try { return (await library(at)) || '' } catch { return '' }
  }
  app.use(AGENT_DISCOVERY_PATHS.llms, only(async (res, at) => res.status(200).type('text/plain; charset=utf-8').send(llmsText(at, { library: await librarySection(at), solids: solids() }))))
  for (const path of [AGENT_DISCOVERY_PATHS.card, AGENT_DISCOVERY_PATHS.cardJson])
    app.use(path, only((res, at) => res.status(200).json(serverCard(at))))
}
