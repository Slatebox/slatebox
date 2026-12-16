// What a person sees who opens /mcp or /mcp/apps in a browser: a small page that says what the
// address is and how to add it to an agent, instead of the JSON-RPC 405 an MCP client gets.
//
// Only a browser's page load is answered with it: a GET (or HEAD) whose Accept names text/html and
// not text/event-stream. Every other request is the endpoint's as before: POST is MCP, and a GET
// that asks for an event stream (the Streamable HTTP transport's GET, which a stateless server
// answers with 405, as the MCP transport spec allows) or names no type still gets that 405.
//
// Static HTML, built once per address: no script, nothing loaded from elsewhere, no cookies.
import { CLAUDE_CONNECTOR_DIRECTORY, isSlateboxCloud, oneClickInstalls } from '../../imports/api/common/mcp-install-links.mjs'

export const BROWSER_PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

export const AGENT_DOCS_URL = 'https://docs.slatebox.com/using-slatebox/use-from-your-agent/'
export const COMPARE_URL = 'https://slatebox.com/compare/whiteboard-mcp-server/'

/** Whether a request to the MCP address is a person's browser asking for a page. */
export function wantsBrowserPage(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  const accept = String(req.headers?.accept || '').toLowerCase()
  return /(^|[\s,])text\/html\s*(;|,|$)/.test(accept) && !accept.includes('text/event-stream')
}

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const LOGO = '<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="-25 -23 50 46" aria-hidden="true" focusable="false"><path d="M16.489 15.372H1.596v7.447h14.893zM-1.596-18.032h-14.893v7.447h14.893zM16.489-2.606H1.596v14.893h14.893zM-1.596-7.394H-25v21.277h23.404zM25-22.819H1.596v17.021H25z"/></svg>'

const STYLE = `
:root{color-scheme:light dark;--ink:#16191d;--soft:#5b6470;--paper:#fbfaf7;--card:#fff;--line:#e4e1da;--code:#f2efe9;--brand:#fbcc88;--accent:#9a5a00}
@media (prefers-color-scheme:dark){:root{--ink:#eceef0;--soft:#a4acb6;--paper:#111418;--card:#181c21;--line:#2a2f36;--code:#22272e;--accent:#fbcc88}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:42rem;margin:0 auto;padding:40px 20px 56px}
header{display:flex;align-items:center;gap:10px;margin-bottom:28px;font-weight:700;letter-spacing:.01em}
.logo{width:28px;height:26px;fill:var(--brand)}
h1{font-size:1.75rem;line-height:1.2;margin:0 0 10px}
h2{font-size:1.05rem;margin:0 0 6px}
p{margin:0 0 12px}
.lede{color:var(--soft);font-size:1.075rem}
.url{display:block;margin:18px 0 24px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--card);font:600 1rem/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;user-select:all;overflow-wrap:anywhere}
section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin:0 0 12px}
section p:last-child,section pre:last-child{margin-bottom:0}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9rem}
code{background:var(--code);padding:1px 6px;border-radius:5px;overflow-wrap:anywhere}
pre{background:var(--code);padding:10px 12px;border-radius:8px;overflow-x:auto;margin:6px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
pre code{background:none;padding:0}
a{color:var(--accent)}
.try{display:inline-block;margin:16px 0 8px;padding:12px 20px;border-radius:10px;background:var(--brand);color:#16191d;font-weight:700;text-decoration:none}
.try:hover{filter:brightness(.96)}
.oneclick{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 20px}
.oneclick a{display:inline-block;padding:10px 16px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-weight:600;text-decoration:none}
.oneclick a:hover{border-color:var(--accent)}
.more{color:var(--soft);margin-top:20px}
footer{margin-top:28px;color:var(--soft);font-size:.875rem}
@media (max-width:480px){section{padding:14px}pre{font-size:.82rem;padding:10px}}
`

function step(title, body) {
  return `<section><h2>${title}</h2>${body}</section>`
}

/**
 * The page for one address. profile: 'full' (/mcp) or 'directory' (/mcp/apps). origin: the app's
 * origin (https://app.slatebox.com on Slatebox Cloud), so a self-hosted server names its own address.
 */
export function mcpBrowserPage({ origin = '', profile = 'full' } = {}) {
  const directory = profile === 'directory'
  const base = origin ? new URL(origin).origin : ''
  const url = `${base}${directory ? '/mcp/apps' : '/mcp'}`
  const full = `${base}/mcp`
  const u = escape(url)
  const title = directory ? 'Slatebox app for agent directories' : "Slatebox's MCP server"
  // Only Slatebox Cloud's /mcp/apps is behind a directory listing; a self-hosted server's /mcp/apps is the same slate tools,
  // added by hand.
  const lede = directory
    ? `${isSlateboxCloud(base) ? 'This is the address behind the Slatebox connector in Claude’s connector directory and the Slatebox app for ChatGPT.' : 'This is the slate-tools address of this Slatebox server, for apps that want single-purpose tools.'} It gives your agent the slate tools: draw mind maps, flowcharts and plans, edit them with you, and show the slate in the chat.`
    : 'This is the address an agent connects to over MCP. Add it to Claude, ChatGPT, Cursor, VS Code or any MCP client, and your agent can draw, read and edit slates with you, joining the canvas as a named cursor beside your team.'
  const vsCode = JSON.stringify({ servers: { slatebox: { type: 'http', url: directory ? full : url } } }, null, 2)
  const cursor = JSON.stringify({ mcpServers: { slatebox: { url: directory ? full : url } } }, null, 2)
  const steps = [
    // Slatebox Cloud's connector is in Claude's connector directory (2026-12-16): its Claude step finds it there first,
    // with Add custom connector as the fallback. A self-hosted Slatebox is in no directory: a custom connector with its address.
    step('Claude', isSlateboxCloud(base)
      ? `<p>In <strong>Settings › Connectors</strong>, find Slatebox in <a href="${escape(CLAUDE_CONNECTOR_DIRECTORY)}" data-claude-directory="">Claude's connector directory</a> and choose <strong>Connect</strong>.${directory ? '' : ` For every tool, choose <strong>Add custom connector</strong> and enter <code>${u}</code> instead.`} In Claude Code: <code>claude mcp add --transport http slatebox ${u}</code></p>`
      : `<p>In <strong>Settings › Connectors</strong>, choose <strong>Add custom connector</strong>, enter <code>${u}</code>, then <strong>Connect</strong>. In Claude Code: <code>claude mcp add --transport http slatebox ${u}</code></p>`),
    step('ChatGPT', directory
      ? `<p>Find Slatebox in ChatGPT's apps, or turn on developer mode for apps and connectors in ChatGPT's settings and create an app named Slatebox with <code>${u}</code> and OAuth authentication.</p>`
      : `<p>In ChatGPT's settings, turn on developer mode for apps and connectors, then create an app named Slatebox with <code>${u}</code> and OAuth authentication.</p>`),
    step('Cursor', `<p>Add Slatebox to <code>.cursor/mcp.json</code> in your project, or <code>~/.cursor/mcp.json</code> for every project, then sign in when Cursor asks:</p><pre><code>${escape(cursor)}</code></pre>`),
    step('VS Code', `<p>Add Slatebox to <code>.vscode/mcp.json</code>, then sign in when VS Code asks:</p><pre><code>${escape(vsCode)}</code></pre>`),
    step('Run it on your machine instead', `<p>The same tools as a local server: <code>npx -y slatebox-mcp</code></p>`),
  ]
  const editors = directory
    ? `<p>For a coding agent in Cursor or VS Code, use the full server, <code>${escape(full)}</code>, which adds the script tool and every method.</p>`
    : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${escape(lede)}">
<title>${escape(title)} · Slatebox</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header>${LOGO}<span>Slatebox</span></header>
<h1>${escape(title)}</h1>
<p class="lede">${escape(lede)}</p>
<code class="url">${u}</code>
<p>You don't need a key: the first time your agent connects, Slatebox signs you in with OAuth and asks which permissions to give it. Disconnect it any time under <strong>Profile › Developer access</strong>.</p>
${editors}
<nav class="oneclick" aria-label="One-click install">${oneClickInstalls(full).map((item) => `<a href="${escape(item.href)}" data-install="${item.id}">${escape(item.label)}</a>`).join('')}</nav>
${steps.join('\n')}
<a class="try" href="${escape(`${base}/new?ref=mcp`)}">Try Slatebox</a>
<p class="more">More: <a href="${AGENT_DOCS_URL}">Use Slatebox from your agent</a> · <a href="${COMPARE_URL}">How Slatebox compares as a whiteboard MCP server</a></p>
<footer>Slatebox is free and open source (MIT). MCP clients: send POST requests to this address.</footer>
</main>
</body>
</html>
`
}
