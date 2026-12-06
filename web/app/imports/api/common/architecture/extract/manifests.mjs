// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a repository is when it is not a program: a docs site (the generator its config file names:
// Retype, Docusaurus, MkDocs, VitePress, Hugo, mdBook, Jekyll) or an agent plugin (a
// Claude or Codex plugin manifest, a plugin marketplace, the MCP servers a .mcp.json connects to).
// Names, descriptions and addresses only (an MCP server's address keeps its host and path, never a
// query or a key).

const SITES = [
  [/(?:^|\/)retype\.ya?ml$/i, 'Retype'],
  [/(?:^|\/)docusaurus\.config\.[cm]?[jt]s$/i, 'Docusaurus'],
  [/(?:^|\/)mkdocs\.ya?ml$/i, 'MkDocs'],
  [/(?:^|\/)\.vitepress\/config\.[cm]?[jt]s$/i, 'VitePress'],
  [/(?:^|\/)book\.toml$/i, 'mdBook'],
  [/(?:^|\/)hugo\.(?:toml|ya?ml|json)$/i, 'Hugo'],
  [/(?:^|\/)_config\.ya?ml$/i, 'Jekyll'],
]
const PLUGINS = [
  [/(?:^|\/)\.claude-plugin\/plugin\.json$/, 'claude'],
  [/(?:^|\/)\.codex-plugin\/plugin\.json$/, 'codex'],
  [/(?:^|\/)(?:\.claude-plugin|\.agents\/plugins)\/marketplace\.json$/, 'marketplace'],
  [/(?:^|\/)\.mcp\.json$/, 'mcp'],
  [/(?:^|\/)gemini-extension\.json$/, 'gemini'],
]

export const match = (path) => SITES.some(([re]) => re.test(path)) || PLUGINS.some(([re]) => re.test(path))

const json = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
const short = (s, n = 200) => (typeof s === 'string' && s.trim() ? s.trim().replace(/\s+/g, ' ').slice(0, n) : null)
// an MCP server's address without its query or anything secret: https://app.slatebox.com/mcp
const address = (url) => {
  try {
    const u = new URL(url)
    return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.host}${u.pathname === '/' ? '' : u.pathname}` : null
  } catch {
    return null
  }
}
function servers(doc) {
  const list = doc?.mcpServers && typeof doc.mcpServers === 'object' ? doc.mcpServers : {}
  return Object.entries(list).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, 8).map(([name, s]) => ({ name: short(name, 60), ...(address(s?.url) && { url: address(s.url) }), ...(typeof s?.command === 'string' && { command: short(s.command.split('/').pop(), 40) }) }))
}

export function extract(path, text) {
  const site = SITES.find(([re]) => re.test(path))
  if (site) return { site: { generator: site[1] } }
  const kind = PLUGINS.find(([re]) => re.test(path))?.[1]
  const doc = json(text)
  if (!kind || !doc || typeof doc !== 'object') return {}
  if (kind === 'mcp') return { plugin: { kind, servers: servers(doc) } }
  if (kind === 'marketplace') return { plugin: { kind, name: short(doc.name, 60), plugins: (Array.isArray(doc.plugins) ? doc.plugins : []).slice(0, 12).map((p) => short(p?.name, 60)).filter(Boolean) } }
  return { plugin: { kind, ...(short(doc.displayName || doc.name, 60) && { name: short(doc.displayName || doc.name, 60) }), ...(short(doc.description) && { description: short(doc.description) }), ...(doc.mcpServers && { servers: servers(doc) }) } }
}
