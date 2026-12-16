// One-click ways to add this server's MCP endpoint to an agent (agent-onramps, 2026-12-11): a Cursor install link, a
// VS Code install link (and VS Code Insiders), the Claude Code and Claude Desktop lines, ChatGPT's steps, and the local
// package. One source for every place that offers them: the in-app Connect your agent sheet (connect-agent-sheet.mjs),
// the browser page at /mcp (server/mcp/browser-page.mjs) and the JSON at /.well-known/mcp (server/mcp/agent-discovery.mjs,
// `install`), which the site and the docs can read rather than keep their own copy. Every address is this server's own,
// so a self-hosted Slatebox hands out its own. The remote server signs the person in with OAuth: no key in any link.
//
// The link formats:
//   Cursor   cursor://anysphere.cursor-deeplink/mcp/install?name=<name>&config=<base64 of the server's JSON config>
//            (https://cursor.com/docs/context/mcp, "Add to Cursor" links)
//   VS Code  vscode:mcp/install?<URL-encoded JSON {name, type, url}> (vscode-insiders: for Insiders)
//            (https://code.visualstudio.com/docs/copilot/customization/mcp-servers, install links)
// MIT, pure, no Meteor and no browser globals: scripts/agent-onramps.test.mjs.

export const MCP_SERVER_NAME = 'slatebox'
export const LOCAL_PACKAGE_COMMAND = 'npx -y slatebox-mcp'

// Claude's connector directory (2026-12-16): the Slatebox connector (Slatebox Cloud's /mcp/apps) is published there, so
// on Slatebox Cloud the Claude step finds Slatebox in the directory first, with Add custom connector and the full /mcp
// address only as the way to every tool. A self-hosted Slatebox is not in any directory: its Claude step stays the
// custom connector with its own address.
// The owner confirmed the listing in a signed-out window on 2026-12-16 ('Slatebox · Community · Connector · by Slatebox
// LLC'): this search is the address that shows it.
export const CLAUDE_CONNECTOR_DIRECTORY = 'https://claude.ai/directory?q=slatebox'
const CLOUD_ORIGIN = 'https://app.slatebox.com'

/** This server's MCP address from any address on it (a self-hosted Slatebox names its own). */
export function mcpUrlOf(origin = 'https://app.slatebox.com') {
  let base = 'https://app.slatebox.com'
  try { base = new URL(origin).origin } catch { /* Slatebox Cloud */ }
  return `${base}/mcp`
}

// The config is ASCII (URL() punycodes and percent-encodes the address), so btoa takes it as it is. btoa and atob are
// globals in browsers and Node 16+; no Buffer reference, so the client bundle pulls in no Buffer shim.
const base64 = (text) => btoa(text)
const unbase64 = (text) => atob(text)

/** Cursor's "Add to Cursor" link for the remote server at url. */
export function cursorInstallLink(url, name = MCP_SERVER_NAME) {
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(base64(JSON.stringify({ url })))}`
}

/** VS Code's install link (insiders: VS Code Insiders) for the remote server at url. */
export function vscodeInstallLink(url, { name = MCP_SERVER_NAME, insiders = false } = {}) {
  return `${insiders ? 'vscode-insiders' : 'vscode'}:mcp/install?${encodeURIComponent(JSON.stringify({ name, type: 'http', url }))}`
}

/** What a Cursor install link carries: { name, config } (tests, and anyone checking a link). */
export function readCursorInstallLink(link) {
  const at = new URL(link)
  return { name: at.searchParams.get('name'), config: JSON.parse(unbase64(at.searchParams.get('config'))) }
}

/** What a VS Code install link carries: { name, type, url }. */
export function readVscodeInstallLink(link) {
  const at = String(link).indexOf('?')
  return JSON.parse(decodeURIComponent(String(link).slice(at + 1)))
}

/** True when address is on Slatebox Cloud (app.slatebox.com), whose connector is in Claude's connector directory. An
 * empty or unreadable address is not: only an address that names Slatebox Cloud gets the directory step. */
export function isSlateboxCloud(address) {
  try { return new URL(address).origin === CLOUD_ORIGIN } catch { return false }
}

/** How Claude (the web and desktop apps) adds this server: the connector directory on Slatebox Cloud, else a custom connector. */
export function claudeConnectorSteps(origin) {
  const url = mcpUrlOf(origin)
  return isSlateboxCloud(url)
    ? `Settings › Connectors, find Slatebox in the connector directory and choose Connect. For every tool, choose Add custom connector with ${url} instead.`
    : `Settings › Connectors › Add custom connector, then ${url}`
}

/**
 * Every way to add this server, for one origin. JSON-safe: /.well-known/mcp serves it as `install`.
 * → { name, url, oauth: true, cursor, vscode, vscodeInsiders, claudeCode, claudeDesktop, chatgpt, local }
 */
export function mcpInstallLinks(origin) {
  const url = mcpUrlOf(origin)
  return {
    name: MCP_SERVER_NAME,
    url,
    oauth: true,
    cursor: { link: cursorInstallLink(url), config: { mcpServers: { [MCP_SERVER_NAME]: { url } } }, file: '.cursor/mcp.json' },
    vscode: { link: vscodeInstallLink(url), config: { servers: { [MCP_SERVER_NAME]: { type: 'http', url } } }, file: '.vscode/mcp.json' },
    vscodeInsiders: { link: vscodeInstallLink(url, { insiders: true }) },
    claudeCode: { command: `claude mcp add --transport http ${MCP_SERVER_NAME} ${url}` },
    claudeDesktop: isSlateboxCloud(url) ? { steps: claudeConnectorSteps(origin), directory: CLAUDE_CONNECTOR_DIRECTORY } : { steps: claudeConnectorSteps(origin) },
    chatgpt: { steps: `Turn on developer mode for apps and connectors, then create an app named Slatebox with ${url} and OAuth.` },
    local: { command: LOCAL_PACKAGE_COMMAND, env: ['SLATEBOX_API_TOKEN'] },
  }
}

/** The one-click buttons a page shows: [{ id, label, href }]. */
export function oneClickInstalls(origin) {
  const links = mcpInstallLinks(origin)
  return [
    { id: 'cursor', label: 'Add to Cursor', href: links.cursor.link },
    { id: 'vscode', label: 'Add to VS Code', href: links.vscode.link },
  ]
}
