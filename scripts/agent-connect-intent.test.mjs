// "How do I connect Claude Code or Cursor to this slate over MCP?" (HN desktop walk on PROD, 2026-12-06): answered with
// Slatebox's own MCP address and setup, before any board edit, drawing or agent call, on a board's chat and on a slate.
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import test from 'node:test'
import { agentConnectReply, asksAgentConnect, matchAgentConnect } from '../web/app/imports/api/common/chat-intents/agent-connect.mjs'
import { ROUTE_ORDER, routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'

const plan = {
  kind: 'launch-plan',
  lanes: [{ label: 'Product' }, { label: 'Engineering' }, { label: 'Marketing' }],
  cards: [{ label: 'Scope' }, { label: 'Design' }, { label: 'Build' }, { label: 'QA' }, { label: 'Launch copy' }, { label: 'Announce' }],
}

test('questions about connecting an agent over MCP are answered with the MCP server', () => {
  for (const said of [
    'How do I connect Claude Code or Cursor to this slate over MCP?',
    'how do i connect claude code to this slate',
    'Can I use Cursor with Slatebox?',
    'Does Slatebox have an MCP server?',
    'What is the MCP URL?',
    'mcp server',
    'Connect my agent to this slate',
    'How can ChatGPT draw on this board?',
    'Is there a Model Context Protocol endpoint?',
    'Set up MCP',
    'How do I add Slatebox to VS Code?',
  ]) assert.equal(asksAgentConnect(said), true, said)
})

test('drawings, board edits, integrations and everything else go on', () => {
  for (const said of [
    'Draw an architecture diagram of our MCP server',
    'Make a flowchart of how Claude Code calls tools',
    'Move Design to Engineering',
    'connect PostHog',
    'Make a mind map of launch ideas',
    'Add three risks as notes next to the plan',
    'Why is QA on the critical path?',
    'Claude is great',
    'Use Claude on this board to sum it up',
    'Ask Cursor to review this slate',
    '',
    'x'.repeat(400) + ' mcp',
    // HN developers asking for a drawing of their own MCP setup, and board edits that name MCP (review 2026-12-06)
    'Can you draw a diagram of how Claude Code talks to our MCP server?',
    'Could you make a flowchart of our MCP server setup?',
    'Can you diagram the architecture of an MCP server with tools and resources?',
    'Add a card for the MCP server',
    'Add MCP auth to the roadmap',
    'Use MCP to pull issues from Linear',
  ]) assert.equal(asksAgentConnect(said), false, said)
  assert.equal(asksAgentConnect(null), false)
})

test('the answer names this install\'s address, the Claude Code line, the Cursor JSON and the setup page', () => {
  const cloud = agentConnectReply()
  assert.match(cloud, /https:\/\/app\.slatebox\.com\/mcp\b/)
  assert.ok(cloud.includes('claude mcp add --transport http slatebox https://app.slatebox.com/mcp'))
  assert.ok(cloud.includes('{"mcpServers":{"slatebox":{"url":"https://app.slatebox.com/mcp"}}}'))
  assert.ok(cloud.includes('.cursor/mcp.json'))
  const own = agentConnectReply('https://slate.example.com/')
  assert.ok(own.includes('claude mcp add --transport http slatebox https://slate.example.com/mcp'))
  assert.doesNotMatch(own, /app\.slatebox\.com/)
  assert.equal(agentConnectReply('not a url'), cloud)
  // Claude (2026-12-16): Slatebox Cloud's connector is in Claude's connector directory, so its Claude line finds it there
  // first, with Add custom connector only for every tool; a self-hosted Slatebox's Claude line is the custom connector.
  const claudeLine = (reply) => reply.split('\n').find((line) => line.startsWith('Claude: '))
  assert.equal(claudeLine(cloud), 'Claude: Settings › Connectors, find Slatebox in the connector directory and choose Connect. For every tool, choose Add custom connector with https://app.slatebox.com/mcp instead.')
  assert.equal(claudeLine(own), 'Claude: Settings › Connectors › Add custom connector, then https://slate.example.com/mcp')
  assert.doesNotMatch(cloud, /in review|not (yet )?listed|isn.t listed/i)
  // copy rules: agent, not AI; no internal words
  assert.doesNotMatch(cloud, /\bAI\b|workshop data|colour|organis/i)
})

test('the router reads it first, on a board too', () => {
  assert.equal(ROUTE_ORDER[0], 'agentConnect')
  const routed = routeChatIntent('How do I connect Claude Code or Cursor to this slate over MCP?', { board: plan, boardOwns: () => false, origin: 'https://app.slatebox.com/' })
  assert.equal(routed.kind, 'agentConnect')
  assert.equal(routed.match.say, agentConnectReply())
  assert.equal(matchAgentConnect('connect PostHog'), null)
  assert.notEqual(routeChatIntent('connect PostHog', {})?.kind, 'agentConnect')
})

test('both chats answer it with the words, with no card and no agent call', () => {
  const client = fs.readFileSync(new URL('../web/app/imports/api/client/chatIntentRoute.js', import.meta.url), 'utf8')
  assert.ok(client.includes("if (routed.kind === 'agentConnect') return { reply: routed.match.say, attach: null }"))
  assert.ok(client.includes('origin: Meteor.absoluteUrl(),'))
  const native = fs.readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const ask = native.slice(native.indexOf('async function ask('))
  assert.ok(ask.indexOf('matchAgentConnect(message,{origin:Meteor.absoluteUrl()})') > 0)
  assert.ok(ask.indexOf('matchAgentConnect(message') < ask.indexOf('routeImport(message'))
})
