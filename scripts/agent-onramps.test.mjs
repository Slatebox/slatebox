// Agent on-ramps (2026-12-11): MCP served 388 calls a day while few people followed into the app and no self-host
// install finished. (1) A tool or exec result that saved a change names the slate's address for the person and one
// line on bringing the team in (forPerson), in its text and its structuredContent; describe and the core write tools
// tell the agent to give the link. (2) One-click install links for Cursor and VS Code, and the Claude Code, Claude,
// ChatGPT and local lines, from one module, on the Connect your agent sheet, the /mcp page and /.well-known/mcp.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { forPerson, forPersonLines, savedSomething, slateLinksIn, typedToolResult, typedToolText, PERSON_LINKS_MAX, SHARE_BY_PERSON } from '../web/app/server/actions/agent-surface.mjs'
import { createMcpHandler, execText } from '../web/app/server/mcp/endpoint.mjs'
import { directoryOutput } from '../web/app/server/mcp/directory.mjs'
import { describeClient } from '../web/app/server/actions/client-render.mjs'
import { serverCard } from '../web/app/server/mcp/agent-discovery.mjs'
import { mcpBrowserPage } from '../web/app/server/mcp/browser-page.mjs'
import { connectAgentSheet } from '../web/app/imports/api/common/connect-agent-sheet.mjs'
import {
  cursorInstallLink, mcpInstallLinks, mcpUrlOf, oneClickInstalls, readCursorInstallLink, readVscodeInstallLink, vscodeInstallLink,
  CLAUDE_CONNECTOR_DIRECTORY, claudeConnectorSteps, isSlateboxCloud,
} from '../web/app/imports/api/common/mcp-install-links.mjs'

const ORIGIN = 'https://app.slatebox.com'
const exec = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/exec-tool.json', import.meta.url), 'utf8'))
const client = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/client.json', import.meta.url), 'utf8'))
const tool = (name) => exec.typed.find((t) => t.name === name)
const saved = (result, method = 'slates.create', extra = {}) => ({
  execId: 'x1', status: 'completed', mode: 'save', idempotencyKey: 'k', logs: [], usage: { calls: 1, maxCalls: 64 },
  calls: [{ n: 1, method, mode: 'save', ok: true, status: 200, ms: 3 }], result, ...extra,
})

// ---------------------------------------------------------------- (1) the link for the person

test('a typed tool that saved a slate: its text gives the open link and the share line, and structuredContent has forPerson', () => {
  const url = `${ORIGIN}/canvas/abc123`
  const output = saved({ shareId: 'abc123', url, revision: 1 })
  const reply = typedToolResult(tool('create_slate'), output, { origin: ORIGIN })
  assert.equal(reply.isError, false)
  assert.deepEqual(reply.structuredContent.forPerson, {
    open: [url],
    say: 'Give the person this link in your reply, so they can open the slate and work on it. Then ask once whether they want their team on it: you can make an invite link teammates open to edit it with them.',
    tell: `Open the slate here: ${url}.`,
    share: 'Offer to bring their team in: create_slate_invite with role "edit" turns on a link teammates open to work on it live (the person agrees first).',
    view: { tool: 'show_slate', arguments: { shareId: 'abc123' } },
  })
  const text = reply.content[0].text.split('\n')
  assert.equal(text[0], 'create_slate: done.')
  assert.equal(text[1], `for the person (show them this link): open it in Slatebox: ${url}`)
  assert.equal(text[2], 'say: Give the person this link in your reply, so they can open the slate and work on it. Then ask once whether they want their team on it: you can make an invite link teammates open to edit it with them.')
  assert.equal(text[3], `tell them: Open the slate here: ${url}.`)
  assert.equal(text[4], 'view: call show_slate with shareId "abc123" to draw the slate here, where your host shows views; give the link either way.')
  assert.match(text[5], /^share: Offer to bring their team in: create_slate_invite/)
  assert.match(text[6], /^result: Data returned by Slatebox/)
  // the rest of the output is untouched
  assert.deepEqual({ ...reply.structuredContent, forPerson: undefined }, { ...output, forPerson: undefined })
})

// mcp-to-people (2026-12-13): 577 MCP calls in 7 days, and people opened none of the agent-made slates. Every saved
// result says to put the link in the reply and, where show_slate is listed, how to draw the slate in the conversation.
test('the view hint names the result\'s own slate: its shareId first, else the first link\'s; none where show_slate is not listed', () => {
  // an invite's link is the invite key's address: the view still draws the slate itself
  const invited = forPerson(saved({ shareId: 'a1', url: `${ORIGIN}/canvas/inviteKey`, role: 'edit' }, 'slates.issueInvite'), { origin: ORIGIN })
  assert.deepEqual(invited.view, { tool: 'show_slate', arguments: { shareId: 'a1' } })
  // a script's nested result: the first link's slate
  const nested = forPerson(saved({ made: [{ shareId: 'b2', url: `${ORIGIN}/canvas/b2` }, { shareId: 'c3' }] }), { origin: ORIGIN })
  assert.deepEqual(nested.view.arguments, { shareId: 'b2' })
  // a host that lists no show_slate (tools=off): the link and the say line, no view line
  const off = forPerson(saved({ shareId: 'a1', revision: 2 }, 'slates.applyOperations'), { origin: ORIGIN, view: false })
  assert.equal(off.view, undefined)
  assert.equal(off.say, 'Give the person this link in your reply, so they can open the slate and work on it. Then ask once whether they want their team on it: you can make an invite link teammates open to edit it with them.')
  const lines = forPersonLines(off)
  assert.equal(lines.length, 4)
  assert.equal(lines[2], `tell them: Open the slate here: ${ORIGIN}/canvas/a1.`)
  assert.doesNotMatch(lines.join('\n'), /show_slate/)
  assert.match(execText(saved({ shareId: 'a1' }, 'slates.applyOperations'), { origin: ORIGIN, view: false }), /\nsay: Give the person this link/)
  assert.doesNotMatch(execText(saved({ shareId: 'a1' }, 'slates.applyOperations'), { origin: ORIGIN, view: false }), /show_slate/)
  assert.match(execText(saved({ shareId: 'a1' }, 'slates.applyOperations'), { origin: ORIGIN }), /\nview: call show_slate with shareId "a1"/)
})

test('an edit that returns only a shareId gets the link from this server\'s origin; a self-hosted server names its own', () => {
  const output = saved({ shareId: 'S_9-x', revision: 7, applied: 3 }, 'slates.applyOperations')
  assert.deepEqual(forPerson(output, { origin: ORIGIN }).open, [`${ORIGIN}/canvas/S_9-x`])
  assert.deepEqual(forPerson(output, { origin: 'https://slates.example.org/any/page' }).open, ['https://slates.example.org/canvas/S_9-x'])
  // no origin and no link: nothing to give
  assert.equal(forPerson(output), null)
})

test('nothing for the person unless a change was saved: a read, a preview, a held or failed run', () => {
  const result = { shareId: 'abc123', url: `${ORIGIN}/canvas/abc123` }
  assert.equal(forPerson({ ...saved(result), calls: [{ n: 1, method: 'slates.get', mode: null, ok: true, status: 200 }] }, { origin: ORIGIN }), null, 'read')
  assert.equal(forPerson({ ...saved(result), calls: [{ n: 1, method: 'slates.create', mode: 'preview', ok: true, status: 200 }] }, { origin: ORIGIN }), null, 'preview')
  assert.equal(forPerson({ ...saved(result), calls: [{ n: 1, method: 'slates.create', mode: 'save', ok: false, status: 409 }] }, { origin: ORIGIN }), null, 'refused')
  assert.equal(forPerson({ ...saved(result), status: 'confirmation_required' }, { origin: ORIGIN }), null, 'held')
  assert.equal(forPerson({ ...saved(result), status: 'failed' }, { origin: ORIGIN }), null, 'failed')
  assert.equal(savedSomething(saved(result)), true)
  const read = typedToolResult(tool('get_slate'), { ...saved(result), calls: [{ n: 1, method: 'slates.get', mode: null, ok: true, status: 200 }] }, { origin: ORIGIN })
  assert.equal(read.structuredContent.forPerson, undefined)
  assert.doesNotMatch(read.content[0].text, /for the person/)
})

test('only this server\'s canvas links, at most three, each slate once; after an invite the share line says to send it', () => {
  const links = slateLinksIn({
    url: `${ORIGIN}/canvas/a1`,
    again: `${ORIGIN}/canvas/a1?note=n2`,
    elsewhere: 'https://other.example.com/canvas/zz',
    notCanvas: `${ORIGIN}/present/a1`,
    items: [{ shareId: 'b2' }, { shareId: 'c3' }, { shareId: 'd4' }, { shareId: 'bad id!' }],
  }, { origin: ORIGIN })
  assert.equal(PERSON_LINKS_MAX, 3)
  assert.deepEqual(links, [`${ORIGIN}/canvas/a1`, `${ORIGIN}/canvas/b2`, `${ORIGIN}/canvas/c3`])
  const invited = forPerson(saved({ shareId: 'a1', url: `${ORIGIN}/canvas/inviteKey`, role: 'edit' }, 'slates.issueInvite'), { origin: ORIGIN })
  assert.deepEqual(invited.open, [`${ORIGIN}/canvas/inviteKey`])
  assert.equal(invited.share, 'Send the invitation link to the team: anyone holding it joins with its role.')
})

test('exec: the same lines in its text, naming slatebox.slates.issueInvite', () => {
  const output = saved({ made: { shareId: 'abc123', url: `${ORIGIN}/canvas/abc123` } })
  const text = execText(output, { origin: ORIGIN })
  assert.match(text, new RegExp(`\\nfor the person \\(show them this link\\): open it in Slatebox: ${ORIGIN}/canvas/abc123\\n`))
  assert.match(text, /share: Offer to bring their team in: slatebox\.slates\.issueInvite\(\{ shareId, role: "edit" \}\)/)
  assert.ok(text.indexOf('for the person') < text.indexOf('result: Data returned'), 'the link before the data')
  assert.doesNotMatch(execText({ ...output, calls: [{ n: 1, method: 'slates.get', ok: true, status: 200, mode: null }] }, { origin: ORIGIN }), /for the person/)
  assert.deepEqual(forPersonLines(null), [])
})

test('a directory tool: the link is in its text; its lean structuredContent stays status and result', () => {
  const output = saved({ shareId: 'abc123', url: `${ORIGIN}/canvas/abc123`, receiptId: 'r' }, 'slates.applyOperations')
  const reply = typedToolResult(tool('edit_slate'), output, { origin: ORIGIN })
  const lean = directoryOutput(reply.structuredContent, 'edit_slate')
  assert.deepEqual(Object.keys(lean), ['status', 'result'])
  assert.equal(lean.result.receiptId, undefined)
  assert.match(reply.content[0].text, new RegExp(`open it in Slatebox: ${ORIGIN}/canvas/abc123`))
  assert.match(typedToolText(tool('edit_slate'), output, { origin: ORIGIN }), /open it in Slatebox/)
})

test('the hosted /mcp names create_slate_invite only where its list shows it: core sends the host to the exec call', async () => {
  let callHandler
  let listHandler
  class Server {
    setRequestHandler(schema, fn) { if (schema === 'call') callHandler = fn; if (schema === 'list') listHandler = fn }
    async connect() {}
    async close() {}
  }
  const replies = []
  class StreamableHTTPServerTransport {
    async handleRequest(_req, res, body) {
      if (body.method === 'tools/call') replies.push(await callHandler({ params: body.params }))
      if (body.method === 'tools/list') replies.push(await listHandler({ params: {} }))
      res.status(200).json({ jsonrpc: '2.0', id: body.id, result: {} })
    }
    async close() {}
  }
  const sdk = { Server, StreamableHTTPServerTransport, ListToolsRequestSchema: 'list', CallToolRequestSchema: 'call' }
  const registry = { get: () => null, run: async () => ({ body: saved({ shareId: 'abc123', revision: 3 }, 'slates.applyOperations') }) }
  const res = () => {
    const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
    return r
  }
  const editIn = async (typedTools) => {
    const handle = createMcpHandler({
      sdk, registry, manifest: { methods: [] }, tools: exec, version: '1', appOrigin: ORIGIN, typedTools,
      // a connection that may make invite links: the share line names the call (agent-slates-opened, below, without it)
      authenticate: async () => ({ kind: 'agent', userId: 'ann', tokenId: 'tok', scopes: ['slates:read', 'slates:write', 'slates:share'] }),
    })
    replies.length = 0
    await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} } }, res())
    await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'edit_slate', arguments: { shareId: 'abc123', plan: { expectedRevision: 2, operations: [] } } } } }, res())
    return { listed: replies[0].tools.map((t) => t.name), reply: replies[1] }
  }
  const core = await editIn('core')
  assert.ok(!core.listed.includes('create_slate_invite'))
  assert.deepEqual(core.reply.structuredContent.forPerson.open, [`${ORIGIN}/canvas/abc123`])
  assert.match(core.reply.content[0].text, /share: Offer to bring their team in: slatebox\.slates\.issueInvite/)
  assert.doesNotMatch(core.reply.content[0].text, /create_slate_invite/)
  // core lists show_slate: the view hint is there
  assert.deepEqual(core.reply.structuredContent.forPerson.view, { tool: 'show_slate', arguments: { shareId: 'abc123' } })
  assert.match(core.reply.content[0].text, /\nsay: Give the person this link in your reply/)
  const all = await editIn('all')
  assert.ok(all.listed.includes('create_slate_invite'))
  assert.match(all.reply.content[0].text, /share: Offer to bring their team in: create_slate_invite/)
  // tools=off lists exec and describe only: a typed tool still answers by name, with the link and no view hint
  const off = await editIn('off')
  assert.ok(!off.listed.includes('show_slate'))
  assert.equal(off.reply.structuredContent.forPerson.view, undefined)
  assert.match(off.reply.content[0].text, /\nsay: Give the person this link in your reply/)
  assert.doesNotMatch(off.reply.content[0].text, /show_slate/)
})

// agent-slates-opened (2026-12-13): all 4 OAuth connections that week (and 8 of the 13 ever made) held slates:read and
// slates:write only, the scopes the 401 asks for, and the share line told their agents to call issueInvite, which those
// tokens are refused (403 insufficient_scope, reproduced on TEST). A connection without slates:share is told the person's way.
test('the hosted /mcp: a read/write connection is never sent to issueInvite or create_slate_invite; the person shares from the slate', async () => {
  let callHandler
  class Server {
    setRequestHandler(schema, fn) { if (schema === 'call') callHandler = fn }
    async connect() {}
    async close() {}
  }
  const replies = []
  class StreamableHTTPServerTransport {
    async handleRequest(_req, res, body) {
      replies.push(await callHandler({ params: body.params }))
      res.status(200).json({ jsonrpc: '2.0', id: body.id, result: {} })
    }
    async close() {}
  }
  const sdk = { Server, StreamableHTTPServerTransport, ListToolsRequestSchema: 'list', CallToolRequestSchema: 'call' }
  const registry = { get: () => null, run: async () => ({ body: saved({ shareId: 'abc123', revision: 3 }, 'slates.applyOperations') }) }
  const res = () => {
    const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
    return r
  }
  const callAs = async (scopes, typedTools, name, args) => {
    const handle = createMcpHandler({
      sdk, registry, manifest: { methods: [] }, tools: exec, version: '1', appOrigin: ORIGIN, typedTools,
      authenticate: async () => ({ kind: 'agent', userId: 'ann', tokenId: 'tok', oauth: true, scopes }),
    })
    replies.length = 0
    await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } }, res())
    return replies[0]
  }
  const readWrite = ['slates:read', 'slates:write']
  const edit = ['edit_slate', { shareId: 'abc123', plan: { expectedRevision: 2, operations: [] } }]
  const script = ['exec', { intent: 'Edit', code: 'return 1' }]
  for (const [typedTools, [name, args]] of [['core', edit], ['all', edit], ['core', script]]) {
    const reply = await callAs(readWrite, typedTools, name, args)
    const text = reply.content[0].text
    assert.doesNotMatch(text, /issueInvite|create_slate_invite/, `${typedTools} ${name}`)
    assert.match(text, /\nshare: To bring their team in, the person presses Share on the slate and copies its link/)
    assert.equal(reply.structuredContent.forPerson.share, SHARE_BY_PERSON)
    // the link is still there, first
    assert.deepEqual(reply.structuredContent.forPerson.open, [`${ORIGIN}/canvas/abc123`])
  }
  // with slates:share the call is named
  const sharing = await callAs([...readWrite, 'slates:share'], 'core', ...script)
  assert.match(sharing.content[0].text, /share: Offer to bring their team in: slatebox\.slates\.issueInvite/)
})

// Tool descriptions say what a tool does, never what the assistant should do (directory review; tool-metadata.test.js
// DENYLIST), so they say the result names the link; describe's next step, a result, asks the agent to give it.
test('describe tells the agent to give the person the link; the core write tools say their result names it', () => {
  assert.match(describeClient(client, {}).next, /After a run that saves, give the person the slate link \(the result's url, or forPerson\.open\)\./)
  for (const name of ['create_slate', 'import_mermaid'])
    assert.match(tool(name).description, /The result names the link that opens it in Slatebox\./, name)
  assert.match(tool('edit_slate').description, /A saved edit's result names the slate's link\./)
  assert.match(tool('create_presentation').description, /a link that plays it/)
  for (const name of ['create_slate', 'import_mermaid', 'edit_slate', 'create_presentation'])
    assert.doesNotMatch(tool(name).description, /\b(give|show|tell) the person\b/i, name)
})

// ---------------------------------------------------------------- (2) one-click install links

test('the Cursor link round-trips: name slatebox, config {url} as base64', () => {
  for (const origin of [ORIGIN, 'https://slates.example.org/canvas/x?y=1', 'http://localhost:3000']) {
    const url = mcpUrlOf(origin)
    const link = cursorInstallLink(url)
    assert.ok(link.startsWith('cursor://anysphere.cursor-deeplink/mcp/install?name=slatebox&config='), link)
    assert.deepEqual(readCursorInstallLink(link), { name: 'slatebox', config: { url } })
    const raw = new URL(link).searchParams.get('config')
    assert.equal(Buffer.from(raw, 'base64').toString('utf8'), JSON.stringify({ url }))
  }
  assert.equal(mcpUrlOf('not a url'), `${ORIGIN}/mcp`)
})

test('the VS Code links round-trip: vscode:mcp/install?<URL-encoded {name, type http, url}>, and Insiders', () => {
  const url = mcpUrlOf('https://slates.example.org')
  const link = vscodeInstallLink(url)
  assert.ok(link.startsWith('vscode:mcp/install?%7B'), link)
  assert.doesNotMatch(link, /[{}" ]/, 'encoded')
  assert.deepEqual(readVscodeInstallLink(link), { name: 'slatebox', type: 'http', url })
  const insiders = vscodeInstallLink(url, { insiders: true })
  assert.ok(insiders.startsWith('vscode-insiders:mcp/install?'))
  assert.deepEqual(readVscodeInstallLink(insiders), { name: 'slatebox', type: 'http', url })
})

test('every way to add this server, for its own address; the lines match the sheet\'s and Ask Slatebox\'s', () => {
  const links = mcpInstallLinks('https://slates.example.org/some/page')
  const url = 'https://slates.example.org/mcp'
  assert.equal(links.url, url)
  assert.equal(links.claudeCode.command, `claude mcp add --transport http slatebox ${url}`)
  assert.equal(links.claudeDesktop.steps, `Settings › Connectors › Add custom connector, then ${url}`)
  assert.match(links.chatgpt.steps, new RegExp(`create an app named Slatebox with ${url} and OAuth`))
  assert.deepEqual(links.cursor.config, { mcpServers: { slatebox: { url } } })
  assert.deepEqual(links.vscode.config, { servers: { slatebox: { type: 'http', url } } })
  assert.equal(links.local.command, 'npx -y slatebox-mcp')
  assert.ok(!JSON.stringify(links).includes('app.slatebox.com'), 'a self-hosted server hands out its own address')
  const sheet = connectAgentSheet('https://slates.example.org')
  const step = (label) => sheet.steps.find((s) => s.label === label)
  assert.equal(step('Claude Code').copy, links.claudeCode.command)
  assert.deepEqual(JSON.parse(step('Cursor').copy), links.cursor.config)
  assert.doesNotMatch(JSON.stringify(links), /\bAI\b|colour|licence/)
})

test('the Connect your agent sheet shows Add to Cursor and Add to VS Code', () => {
  const sheet = connectAgentSheet(ORIGIN)
  assert.deepEqual(sheet.oneClick, oneClickInstalls(ORIGIN))
  assert.deepEqual(sheet.oneClick.map((b) => [b.id, b.label]), [['cursor', 'Add to Cursor'], ['vscode', 'Add to VS Code']])
  assert.deepEqual(readCursorInstallLink(sheet.oneClick[0].href).config, { url: `${ORIGIN}/mcp` })
  const jsx = readFileSync(new URL('../web/app/imports/ui/components/ConnectAgentSheet.jsx', import.meta.url), 'utf8')
  assert.match(jsx, /sheet\.oneClick\.map\(\(item\) =>/)
  assert.match(jsx, /href=\{item\.href\}/)
  assert.match(jsx, /minHeight: 44/)
})

test('/.well-known/mcp carries install, and the /mcp page has the two one-click links (HTML-escaped)', () => {
  const card = serverCard('https://slates.example.org')
  assert.deepEqual(card.install, mcpInstallLinks('https://slates.example.org'))
  assert.deepEqual(JSON.parse(JSON.stringify(card.install)), card.install, 'JSON-safe')
  const page = mcpBrowserPage({ origin: ORIGIN })
  const hrefs = [...page.matchAll(/<a href="([^"]+)" data-install="(\w+)">/g)].map((m) => [m[2], m[1].replaceAll('&amp;', '&')])
  assert.deepEqual(hrefs, oneClickInstalls(ORIGIN).map((b) => [b.id, b.href]))
  const apps = mcpBrowserPage({ origin: ORIGIN, profile: 'directory' })
  assert.match(apps, /data-install="cursor"/)
  assert.ok(apps.includes(readCursorInstallLink(oneClickInstalls(ORIGIN)[0].href).config.url), 'the full server, not /mcp/apps')
  assert.doesNotMatch(page, /<script/)
})

// agent-slates-opened (2026-12-13): agents with Slatebox installed connected daily and called nothing (codex: 57
// connections, 0 tool calls). Every instruction set (full, core, exec-only, the directory's) says a requested diagram,
// plan, board or course becomes a slate, not chat text.
test('every instruction set says a requested diagram, plan, board or course is drawn on a slate, not left as chat text', async () => {
  const { DIRECTORY_INSTRUCTIONS } = await import('../web/app/server/mcp/directory.mjs')
  for (const [where, text] of [['full', exec.instructions], ['core', exec.instructionsCore], ['exec-only', exec.instructionsExecOnly], ['directory', DIRECTORY_INSTRUCTIONS]]) {
    assert.match(text, /Diagrams, mind maps, flowcharts, whiteboards, brainstorms, retro boards, Gantt plans, courses and slides asked for are drawn on a slate \(a link the team edits live\), not chat text/, where)
    if (where !== 'directory') assert.ok(text.length <= 1000, `${where}: ${text.length}`)
  }
})

// ---------------------------------------------------------------- (3) the Claude plugin in the README

// Claude's directory (2026-12-16): the Slatebox connector is published in Claude's connector directory, and the Slatebox
// plugin in its plugin directory (2026-12-14). The README's Claude row finds Slatebox in the connector directory, linked,
// with Add custom connector only as the way to every tool or a self-hosted Slatebox; the plugin row, right after it, links
// the plugin and adds the connector from the directory. Nothing says the connector is in review or not listed.
const CLAUDE_IN_REVIEW = /\bconnector\b[^.\n]{0,80}\b(still in review|in review|under review|pending (directory )?approval|not (yet )?listed|isn['’]t listed yet)\b|\badd it (yourself )?first as a custom connector\b/i
test('README: Claude finds Slatebox in the connector directory, the plugin row sits beside it, and nothing says the connector is in review', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const plugin = 'https://claude.ai/customize/plugins/id/60024c4a-0427-4e68-850c-b95535c21a3e%40anthropic-plugin-directory'
  const connect = readme.slice(readme.indexOf('## Connect your agent'), readme.indexOf('\n#', readme.indexOf('## Connect your agent') + 5))
  const rows = connect.split('\n').filter((line) => line.startsWith('| **Claude'))
  const claude = rows.find((line) => line.startsWith('| **Claude** '))
  const pluginRow = rows.find((line) => line.startsWith('| **Claude plugin** '))
  assert.ok(claude && claude.includes(`[Claude's connector directory](${CLAUDE_CONNECTOR_DIRECTORY})`), 'the Claude row links Claude\'s connector directory')
  assert.ok(claude.indexOf('connector directory') < claude.indexOf('Add custom connector'), 'the Claude row leads with the directory; the custom connector is the fallback')
  assert.ok(connect.includes(`[Claude's connector directory](${CLAUDE_CONNECTOR_DIRECTORY})`) && connect.indexOf('connector directory') < connect.indexOf('| Client |'), 'the Connect your agent lead names the connector directory for Claude')
  assert.ok(claude.includes('`https://app.slatebox.com/mcp/apps`'), 'the Claude row still gives the custom-connector step, with the directory connector\'s address')
  assert.ok(pluginRow, 'the Connect your agent table has a Claude plugin row')
  assert.ok(pluginRow.includes('](' + plugin), 'the Claude plugin row links the plugin in Claude\'s plugin directory')
  assert.equal(rows.indexOf(pluginRow), rows.indexOf(claude) + 1, 'the plugin row sits right after the Claude row')
  assert.match(pluginRow, /Add the Slatebox connector first from Claude's connector directory/)
  // Since plugin 0.2.6 the plugin holds only skills and commands (no .mcp.json), written for the tools on /mcp/apps.
  assert.ok(pluginRow.includes('`https://app.slatebox.com/mcp/apps`'), 'the Claude plugin row names /mcp/apps, the address its skills are written for')
  assert.ok(pluginRow.includes('`claude mcp add --transport http slatebox https://app.slatebox.com/mcp/apps`'), 'the Claude plugin row gives the Claude Code command for /mcp/apps')
  for (const line of readme.split('\n').filter((l) => l.includes('](' + plugin))) {
    assert.ok(line.includes('https://app.slatebox.com/mcp/apps'), 'every README line that links the plugin gives /mcp/apps: ' + line.slice(0, 80))
  }
  assert.doesNotMatch(readme, /\b(it|plugin) (brings|installs|comes with) (the |its )?(Slatebox |MCP )*server\b|\bbrings (the |its )?(\S+ )?(MCP )?server with it\b/i, 'the README never says the Claude plugin brings the server (it holds only skills and commands since 0.2.6)')
  assert.doesNotMatch(readme, CLAUDE_IN_REVIEW, 'the README never says the Claude connector is in review or not listed')
})

// The connect steps the app hands out (the Connect your agent sheet, Ask Slatebox, /.well-known/mcp, the /mcp pages):
// on Slatebox Cloud the Claude step finds Slatebox in Claude's connector directory first and links it; a self-hosted
// Slatebox is in no directory, so its Claude step is the custom connector with its own address.
test('Claude steps: the connector directory on Slatebox Cloud, a custom connector on a self-hosted Slatebox', () => {
  assert.match(CLAUDE_CONNECTOR_DIRECTORY, /^https:\/\/claude\.ai\/directory\b/)
  assert.equal(isSlateboxCloud('https://app.slatebox.com/mcp'), true)
  for (const other of ['https://slates.example.org', '', 'not a url', 'https://test.slatebox.com']) assert.equal(isSlateboxCloud(other), false, other)
  const cloud = mcpInstallLinks(ORIGIN)
  assert.equal(cloud.claudeDesktop.directory, CLAUDE_CONNECTOR_DIRECTORY)
  assert.match(cloud.claudeDesktop.steps, /^Settings › Connectors, find Slatebox in the connector directory and choose Connect\./)
  assert.ok(cloud.claudeDesktop.steps.indexOf('connector directory') < cloud.claudeDesktop.steps.indexOf('Add custom connector'), 'the custom connector is the fallback')
  assert.equal(claudeConnectorSteps(ORIGIN), cloud.claudeDesktop.steps)
  const own = mcpInstallLinks('https://slates.example.org')
  assert.equal(own.claudeDesktop.directory, undefined)
  assert.doesNotMatch(own.claudeDesktop.steps, /directory/)
  // the sheet links the directory on Cloud only
  const sheetStep = (origin) => connectAgentSheet(origin).steps.find((s) => s.label === 'Claude')
  assert.deepEqual(sheetStep(ORIGIN).link, { label: 'Open Claude’s connector directory', href: CLAUDE_CONNECTOR_DIRECTORY })
  assert.equal(sheetStep('https://slates.example.org').link, undefined)
  const jsx = readFileSync(new URL('../web/app/imports/ui/components/ConnectAgentSheet.jsx', import.meta.url), 'utf8')
  assert.match(jsx, /\{step\.link && \(\s*<Button variant="outlined" href=\{step\.link\.href\} target="_blank" rel="noopener noreferrer" data-connect-agent-directory=""/)
  // /.well-known/mcp carries the directory on Cloud
  assert.equal(serverCard(ORIGIN).install.claudeDesktop.directory, CLAUDE_CONNECTOR_DIRECTORY)
  // the /mcp and /mcp/apps pages
  for (const profile of ['full', 'directory']) {
    const claudeStep = (origin) => mcpBrowserPage({ origin, profile }).match(/<h2>Claude<\/h2>([\s\S]*?)<\/p>/)?.[1] ?? ''
    const onCloud = claudeStep(ORIGIN)
    assert.ok(onCloud.includes(`<a href="${CLAUDE_CONNECTOR_DIRECTORY}" data-claude-directory="">Claude's connector directory</a>`), profile + ': the Claude step links the directory')
    assert.ok(!onCloud.includes('Add custom connector') || onCloud.indexOf('connector directory') < onCloud.indexOf('Add custom connector'), profile + ': the directory comes first')
    for (const origin of ['https://slates.example.org', '']) {
      const selfHosted = claudeStep(origin)
      assert.match(selfHosted, /Add custom connector/, profile + ' ' + origin)
      assert.doesNotMatch(selfHosted, /directory/, profile + ' ' + origin + ': a self-hosted Slatebox is in no directory')
    }
    assert.doesNotMatch(mcpBrowserPage({ origin: ORIGIN, profile }), CLAUDE_IN_REVIEW, profile)
    // a self-hosted /mcp/apps page never says it is behind a directory listing, in its lede or its steps
    for (const origin of ['https://slates.example.org', '']) assert.doesNotMatch(mcpBrowserPage({ origin, profile }), /connector directory/, profile + ' ' + origin)
  }
  // Profile › Developer access
  const access = readFileSync(new URL('../web/app/imports/ui/components/profile/DeveloperAccess.jsx', import.meta.url), 'utf8')
  assert.match(access, /\{isSlateboxCloud\(instance\.connect\.hosted\) \? \(\s*<Typography data-claude-directory="">\s*In Claude, find Slatebox in\{' '\}\s*<a href=\{CLAUDE_CONNECTOR_DIRECTORY\}/)
})

