// "Connect your agent (MCP)" in the app (arrival-friction-2, LAUNCH-CRITICAL). The HN walk on PROD (2026-12-06,
// hn-journey/desktop/05c-menu.png, 05d-slate-settings.png): neither the canvas menu nor the slate menu had a way to
// connect your own agent; only the site's strip linked /mcp, and "Agents › Invite agent" goes the other way (outside
// servers brought in). The sheet shows this install's /mcp address and the same steps Ask Slatebox answers with
// (chat-intents/agent-connect.mjs agentConnectReply), read from that answer so the two can never drift apart. A
// self-hosted server shows its own address. Pure: scripts/arrival-connect-agent.test.mjs.
import { agentConnectReply } from './chat-intents/agent-connect.mjs'
import { mcpInstallLinks, oneClickInstalls } from './mcp-install-links.mjs'

export const CONNECT_AGENT_WORDS = Object.freeze({
  label: 'Connect your agent (MCP)',
  hint: 'Claude, ChatGPT, Cursor and more',
  title: 'Connect your agent',
  address: 'MCP server address',
  copy: 'Copy',
  copied: 'Copied',
  more: 'Every step, VS Code too',
  oneClick: 'One click',
  oneClickHint: 'Opens the editor and adds Slatebox; you sign in when it first connects.',
  claudeDirectory: 'Open Claude’s connector directory',
})

// What each step's copy button takes from its line: the command, the JSON, or the address.
const COPY_OF = Object.freeze({
  'Claude Code': (text) => text,
  Cursor: (text) => text.match(/\{.*\}(?=\s+to\s)/)?.[0] ?? null,
})

/**
 * The sheet for this install. origin: the app's own origin (window.location.origin).
 * → { url, intro, oneClick: [{ id, label, href }], steps: [{ label, text, copy, link? }], more: { label, href } }
 * oneClick: the Cursor and VS Code install links (mcp-install-links.mjs), for this install's own address.
 * On Slatebox Cloud the Claude step links Claude's connector directory ({ label, href }), where the Slatebox connector is.
 */
export function connectAgentSheet(origin) {
  const [intro, ...lines] = agentConnectReply(origin).split('\n')
  const directory = mcpInstallLinks(origin).claudeDesktop.directory
  const url = intro.match(/MCP server: (\S+?)\.(?:\s|$)/)?.[1] ?? null
  const steps = []
  let more = null
  for (const line of lines) {
    const at = line.indexOf(': ')
    if (at < 0) continue
    const label = line.slice(0, at)
    const text = line.slice(at + 2)
    if (label.startsWith('Every step')) { more = { label: CONNECT_AGENT_WORDS.more, text: line, href: url }; continue }
    const copyOf = COPY_OF[label]
    const step = { label, text, copy: copyOf ? copyOf(text) : (text.includes(url) ? url : null) }
    if (label === 'Claude' && directory) step.link = { label: CONNECT_AGENT_WORDS.claudeDirectory, href: directory }
    steps.push(step)
  }
  return { url, intro, oneClick: oneClickInstalls(origin), steps, more }
}
