// Connect your agent (MCP) in the app (arrival-friction-2, LAUNCH-CRITICAL). The HN walk on PROD (2026-12-06,
// hn-journey/desktop/05c-menu.png and 05d-slate-settings.png): no menu in the app offered a way to connect your own agent.
// Now the canvas menu (guests included) and the slate menu open a sheet with this install's /mcp address, the claude mcp
// add line, and the Claude, ChatGPT and Cursor steps, read from Ask Slatebox's own answer so the two always match.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { CONNECT_AGENT_WORDS, connectAgentSheet } from '../web/app/imports/api/common/connect-agent-sheet.mjs'
import { agentConnectReply } from '../web/app/imports/api/common/chat-intents/agent-connect.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('the sheet: this install\'s /mcp address, the claude mcp add line, Claude, ChatGPT and Cursor', () => {
  const cloud = connectAgentSheet('https://app.slatebox.com')
  assert.equal(cloud.url, 'https://app.slatebox.com/mcp')
  assert.deepEqual(cloud.steps.map((s) => s.label), ['Claude Code', 'Claude', 'ChatGPT', 'Cursor'])
  const step = (label) => cloud.steps.find((s) => s.label === label)
  assert.equal(step('Claude Code').copy, 'claude mcp add --transport http slatebox https://app.slatebox.com/mcp')
  assert.equal(step('Claude').copy, 'https://app.slatebox.com/mcp')
  assert.equal(step('ChatGPT').copy, 'https://app.slatebox.com/mcp')
  assert.deepEqual(JSON.parse(step('Cursor').copy), { mcpServers: { slatebox: { url: 'https://app.slatebox.com/mcp' } } })
  assert.equal(cloud.more.href, 'https://app.slatebox.com/mcp')
  // a self-hosted server shows its own address, everywhere in the sheet
  const own = connectAgentSheet('https://slates.example.org/some/page?x=1')
  assert.equal(own.url, 'https://slates.example.org/mcp')
  assert.ok(own.steps.every((s) => !/app\.slatebox\.com/.test(s.text + s.copy)))
})

test('the sheet says exactly what Ask Slatebox says (one source of words)', () => {
  const origin = 'https://slates.example.org'
  const sheet = connectAgentSheet(origin)
  const reply = agentConnectReply(origin).split('\n')
  assert.equal(sheet.intro, reply[0])
  assert.deepEqual(sheet.steps.map((s) => `${s.label}: ${s.text}`), reply.slice(1, -1))
  assert.equal(sheet.more.text, reply.at(-1))
  assert.equal(CONNECT_AGENT_WORDS.label, 'Connect your agent (MCP)')
  assert.doesNotMatch(JSON.stringify([sheet, CONNECT_AGENT_WORDS]), /\bAI\b|colour|licence/)
})

test('both menus open it, a guest\'s too; it is mounted once and not left off on a phone', () => {
  const toolbar = app('imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /\{ key: 'mcp', label: CONNECT_AGENT_WORDS\.label, hint: CONNECT_AGENT_WORDS\.hint, icon: <HubOutlined \/>, run: \(\) => setConnectAgent\(true\) \},/)
  assert.doesNotMatch(toolbar.match(/const LARGER_SCREEN_ITEMS = new Set\(\[[^\]]*\]\)/)[0], /'mcp'/)
  const main = app('imports/ui/Main.jsx')
  const nav = main.slice(main.indexOf('const canvasNav = ('), main.indexOf('const appBarAndDrawer'))
  assert.match(nav, /onClick=\{\(\) => \{ closeCanvasNav\(\); setConnectAgent\(true\) \}\}/)
  assert.match(nav, /<ListItemText primary=\{CONNECT_AGENT_WORDS\.label\}/)
  // not behind a sign-in: the row sits outside the guest and signed-in branches
  const row = nav.slice(nav.indexOf('data-connect-agent-nav') - 400, nav.indexOf('data-connect-agent-nav'))
  assert.doesNotMatch(row, /\{(guest|signedIn|loadedUser) &&/)
  assert.equal(main.match(/<ConnectAgentSheet \/>/g)?.length, 1)
  const sheet = app('imports/ui/components/ConnectAgentSheet.jsx')
  assert.match(sheet, /connectAgentSheet\(window\.location\.origin\)/)
  assert.match(sheet, /fullScreen=\{phone\}/)
})
