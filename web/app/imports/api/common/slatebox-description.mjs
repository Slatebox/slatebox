// What Slatebox is, in one sentence, everywhere an agent, a registry or a search engine reads it (agents A9, 2026-12-11).
// Three different one-liners (the site's mcp.json, this app's /.well-known/mcp, the MCP Registry's server.json, npm and
// GitHub) split the entity agents build from them; these two constants are the only source, and
// scripts/sync-descriptions.mjs writes them into the files that cannot import them (server.json, the npm manifests and
// READMEs) and checks them (--check), and compares the live copies (--live, report only: registry, npm, GitHub, both
// /.well-known/mcp addresses).
//
// SLATEBOX_DESCRIPTION is the site's llms.txt opening sentence (slatebox-home llms.txt), for prose: the npm description,
// the READMEs' bold opening and the GitHub repository's description. SLATEBOX_DESCRIPTION_SHORT is the same sentence cut
// to the MCP Registry's 100 characters, for the machine cards: server.json and /.well-known/mcp(.json).
// SLATEBOX_DESCRIPTION_SERVER is that sentence as the MCP server says it (serverInfo, the MCP server card).

export const SLATEBOX_DESCRIPTION =
  'Slatebox is the free, open-source (MIT) team canvas for people and agents: an online whiteboard and diagram canvas where people and agents draw, sort and present together.'

export const SLATEBOX_DESCRIPTION_SHORT = 'Free, open-source (MIT) team canvas for people and agents: an online whiteboard and diagram canvas.'

/**
 * What the MCP server itself says it is (initialize's serverInfo and the server card at /.well-known/mcp/server-card.json):
 * the short sentence without "Free", because the Claude and ChatGPT directories refuse promotional words in what a
 * server sends an agent (agent-surface.mjs PROMOTIONAL_WORDS). The same sentence otherwise.
 */
export const SLATEBOX_DESCRIPTION_SERVER = SLATEBOX_DESCRIPTION_SHORT.replace(/^Free, open-source/, 'Open-source')

/** The MCP Registry refuses a server.json description longer than this. */
export const REGISTRY_DESCRIPTION_MAX = 100
