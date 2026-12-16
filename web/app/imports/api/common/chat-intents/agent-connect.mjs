// "How do I connect Claude Code or Cursor to this slate over MCP?" (HN desktop walk on PROD, 2026-12-06): the board's
// agent turn answered after 14 s that it had "no MCP connection details … in the workshop data provided". Slatebox's own
// MCP server is the answer, from this install's address, with no agent call: the same words on a board's chat and on
// the slate's Ask Slatebox (route.mjs ROUTE_ORDER 'agentConnect', first). The setup steps match server/mcp/browser-page.mjs.
// MIT, pure (no Meteor): scripts/agent-connect-intent.test.mjs.
import { claudeConnectorSteps } from '../mcp-install-links.mjs'

const MCP = /\b(?:mcp|model\s+context\s+protocol)\b/i
// An outside agent or the person's own one.
const AGENT = /\b(?:claude(?:\s+(?:code|desktop))?|cursor|chat\s?gpt|codex|vs\s?code|copilot|windsurf|cline|gemini\s+cli|(?:my|our|your|an?)\s+(?:own\s+)?(?:coding\s+)?(?:agents?|llms?))\b/i
const CONNECT = /\b(?:connect(?:s|ed|ing)?|hook(?:\s+up)?|plug(?:\s+in)?|wire(?:\s+up)?|link|set\s*up|setup|install|integrate|add|use|access|point|talk\s+to|work\s+(?:on|with)|draw\s+on|edit)\b/i
const SETUP = /\b(?:connect|hook\s+up|plug\s+in|wire\s+up|link|set\s*up|integrate|install)\b/i
const QUESTION = /^(?:how|can|could|is|are|does|do|where|what|which|any)\b|\?\s*$/i
const SERVER = /\b(?:server|endpoint|url|address|config(?:uration)?|token|connector)\b/i
const HERE = /\b(?:to|with|on|into)\s+(?:this\s+|the\s+|my\s+|our\s+)?(?:slate|slatebox|board|canvas)\b/i
// A drawing asked for that only mentions MCP or an agent ("Draw an architecture diagram of our MCP server", "Can you
// diagram how Claude Code talks to our MCP server?") is a drawing; only a how/where question keeps a drawing word.
const DRAWING = /^(?:(?:please\s+)?(?:make|draw|create|sketch|build|generate|diagram|map)\b)|\b(?:diagram|flow\s*-?\s*chart|architecture|mind\s*-?\s*map|sequence|org\s+chart)\b/i
const HOW = /^(?:how|where)\b/i
// A board edit that names MCP ("Add MCP auth to the roadmap", "Add a card for the MCP server") is the board's.
const EDIT = /^(?:please\s+)?(?:add|put|move|rename|remove|delete|drop|mark|assign|change|update|label|tag|note|list|write|use)\b/i

/** Whether the message asks how to connect an agent to Slatebox over MCP. */
export function asksAgentConnect(message) {
  const words = String(message ?? '').trim()
  if (!words || words.length > 300) return false
  const asking = QUESTION.test(words)
  if (DRAWING.test(words) && !HOW.test(words)) return false
  if (EDIT.test(words) && !asking) return false
  // MCP named: asked about, or told to set up ("Set up MCP"), or just the words ("mcp server").
  if (MCP.test(words)) return asking || SETUP.test(words) || (SERVER.test(words) && words.split(/\s+/).length <= 4)
  // Without MCP named: an agent and Slatebox or this slate, asked about ("Can I use Cursor with Slatebox?") or told to
  // connect ("Connect my agent to this slate"). "Use Claude on this board to sum it up" is a request, not a setup question.
  if (!AGENT.test(words) || !(HERE.test(words) || /\bslatebox\b/i.test(words) || SERVER.test(words))) return false
  return asking ? CONNECT.test(words) : SETUP.test(words)
}

/** The answer: this install's MCP address and how Claude, Claude Code, ChatGPT and Cursor add it. `origin`: this app's origin. */
export function agentConnectReply(origin = 'https://app.slatebox.com') {
  let base = 'https://app.slatebox.com'
  try { base = new URL(origin).origin } catch { /* Slatebox Cloud */ }
  const url = `${base}/mcp`
  return [
    `Slatebox has its own MCP server: ${url}. Any agent that speaks MCP can draw, read and edit your slates with you, and joins this slate as a named pointer beside your team. Connecting needs a free Slatebox account; you sign in when your agent asks.`,
    `Claude Code: claude mcp add --transport http slatebox ${url}`,
    `Claude: ${claudeConnectorSteps(base)}`,
    `ChatGPT: turn on developer mode for apps and connectors, then create an app named Slatebox with ${url} and OAuth.`,
    `Cursor: add {"mcpServers":{"slatebox":{"url":"${url}"}}} to .cursor/mcp.json, then sign in when Cursor asks.`,
    `Every step, VS Code too: open ${url} in your browser.`,
  ].join('\n')
}

/** { say } for a message that asks how to connect an agent, else null. */
export function matchAgentConnect(message, { origin } = {}) {
  return asksAgentConnect(message) ? { say: agentConnectReply(origin) } : null
}
