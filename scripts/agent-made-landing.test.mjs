// Agent-made slate landing (2026-12-16). Agents make slates through MCP every day, and few of those slates are opened by a
// person. Two rough edges on the way from the agent's reply to the slate:
// (1) The tool result told the agent to hand over the link, but not who can open it. An agent's new slate is private, so
//     an agent that said "here is your slate, share it with your team" sent teammates to a closed door. Now every saved
//     result carries tell: one plain sentence the agent can pass on as written, true to what the call did (madeAccess).
// (2) The person opens the link in a browser where they are not signed in (a phone, another browser than the agent's).
//     The page went to the sign-in page saying "ask them for an invite link" (wrong for the owner), and signing in went
//     home, not to the slate. Now signed out (or a guest) the words say signing in opens it, and sign-in comes back to it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  TELL_INVITE, TELL_INVITED, TELL_PRIVATE, TELL_PROJECT, TELL_SHARE, forPerson, forPersonLines, madeAccess, tellLine, typedToolResult,
} from '../web/app/server/actions/agent-surface.mjs'
import { createMcpHandler } from '../web/app/server/mcp/endpoint.mjs'
import { NO_ACCESS_MESSAGE, NO_ACCESS_SIGNED_OUT_MESSAGE, NO_ACCESS_TITLE, noAccessFor } from '../web/app/imports/api/common/no-access.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'
import { signupReturn } from '../web/app/imports/ui/pages/signup-return.mjs'

const ORIGIN = 'https://app.slatebox.com'
const exec = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/exec-tool.json', import.meta.url), 'utf8'))
const tool = (name) => exec.typed.find((t) => t.name === name)
const saved = (result, method = 'slates.create') => ({
  execId: 'x1', status: 'completed', mode: 'save', idempotencyKey: 'k', logs: [], usage: { calls: 1, maxCalls: 64 },
  calls: [{ n: 1, method, mode: 'save', ok: true, status: 200, ms: 3 }], result,
})
const url = `${ORIGIN}/canvas/abc123`

// ---------------------------------------------------------------- (1) the sentence the agent passes on

test('madeAccess: a new slate is private, in a project its people open it; a call on an existing slate makes none', () => {
  assert.equal(madeAccess('create_slate', { kind: 'diagram', brief: 'a -> b' }), 'private')
  assert.equal(madeAccess('create_slate', { brief: 'x', projectId: 'p1' }), 'project')
  assert.equal(madeAccess('copy_slate', { shareId: 's1' }), 'private')
  assert.equal(madeAccess('copy_slate', { shareId: 's1', projectId: 'p1' }), 'project')
  for (const name of ['import_mermaid', 'import_diagram', 'create_presentation']) {
    assert.equal(madeAccess(name, { mermaid: 'mindmap' }), 'private', name)
    assert.equal(madeAccess(name, { topic: 't', projectId: 'p1' }), 'project', name)
    // drawn on (or presented from) a slate that already exists: its access is whatever it was
    assert.equal(madeAccess(name, { shareId: 's1' }), null, name)
  }
  for (const name of ['edit_slate', 'create_slate_invite', 'style_presentation', 'add_comment', 'nope'])
    assert.equal(madeAccess(name, { shareId: 's1' }), null, name)
  assert.equal(madeAccess('create_slate'), 'private')
  assert.equal(madeAccess('create_slate', null), 'private')
})

test('tellLine: the link and who can open it, as a sentence for the person', () => {
  const open = [url]
  assert.equal(tellLine({ open, made: 'private' }), `Your slate is ready: ${url}. It is private for now. I can make an invite link for your team.`)
  // a connection without slates:share cannot make the invite: the person's own step
  assert.equal(tellLine({ open, made: 'private', canShare: false }), `Your slate is ready: ${url}. It is private for now. To bring your team in, press Share on it and copy the link.`)
  assert.equal(tellLine({ open, made: 'private', canShare: null }), `Your slate is ready: ${url}. ${TELL_PRIVATE} ${TELL_INVITE}`)
  // the team offer is once per slate: a later result says who can open it, nothing more
  assert.equal(tellLine({ open, made: 'private', offer: false }), `Your slate is ready: ${url}. ${TELL_PRIVATE}`)
  assert.equal(tellLine({ open, made: 'project' }), `Your slate is ready: ${url}. ${TELL_PROJECT}`)
  // after an invite the link is the one to send, and anyone holding it gets in
  assert.equal(tellLine({ open, invited: true, made: 'private' }), `Here is the link to share: ${url}. ${TELL_INVITED}`)
  // not a new slate (an edit, a script): never a claim about who can open it
  assert.equal(tellLine({ open }), `Open the slate here: ${url}.`)
  assert.equal(tellLine({ open: [url, `${ORIGIN}/canvas/b2`] }), `Open the slate here: ${url}, ${ORIGIN}/canvas/b2.`)
  // true for a team too: its admins can open a member's slate, so never "only you"
  assert.doesNotMatch(TELL_PRIVATE, /only you/i)
  // plain words: no "AI", no all-caps tokens, US spelling
  for (const line of [TELL_PRIVATE, TELL_INVITE, TELL_SHARE, TELL_PROJECT, TELL_INVITED]) {
    assert.doesNotMatch(line, /\bAI\b|[A-Z]{3,}/)
    assert.ok(line.length <= 80, line)
  }
})

test('a create_slate result: the tell line follows the say line, and forPerson.tell holds the same sentence', () => {
  const reply = typedToolResult(tool('create_slate'), saved({ shareId: 'abc123', url }), { origin: ORIGIN, made: 'private' })
  const lines = reply.content[0].text.split('\n')
  assert.equal(lines[1], `for the person (show them this link): open it in Slatebox: ${url}`)
  assert.match(lines[2], /^say: Give the person this link/)
  assert.equal(lines[3], `tell them: Your slate is ready: ${url}. It is private for now. I can make an invite link for your team.`)
  assert.equal(reply.structuredContent.forPerson.tell, lines[3].slice('tell them: '.length))
  // nothing saved, nothing to tell
  assert.equal(forPerson({ ...saved({ shareId: 'abc123', url }), status: 'failed' }, { origin: ORIGIN, made: 'private' }), null)
  // the once-per-slate answer keeps the sentence
  const later = forPerson(saved({ shareId: 'abc123', url }), { origin: ORIGIN, made: 'private', offer: false })
  assert.equal(later.tell, `Your slate is ready: ${url}. ${TELL_PRIVATE}`)
  assert.ok(forPersonLines(later).includes(`tell them: ${later.tell}`))
})

// The hosted /mcp and the directory's /mcp/apps, end to end through the handler.
async function callTool({ profile = 'full', name, args, result, scopes = ['slates:read', 'slates:write', 'slates:share'] }) {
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
  const registry = { get: () => null, run: async () => ({ body: result }) }
  const res = () => {
    const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
    return r
  }
  const handle = createMcpHandler({
    sdk, registry, manifest: { methods: [] }, tools: exec, version: '1', appOrigin: ORIGIN, typedTools: 'core', profile,
    authenticate: async () => ({ kind: 'agent', userId: 'ann', tokenId: 'tok', oauth: true, scopes }),
  })
  await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} } }, res())
  await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } } }, res())
  return { listed: replies[0].tools, reply: replies[1] }
}

test('hosted /mcp: create_slate says the slate is private; import_mermaid into a project says its people open it', async () => {
  const made = await callTool({ name: 'create_slate', args: { kind: 'diagram', brief: 'Flow:\na -> b' }, result: saved({ shareId: 'abc123', url }) })
  assert.match(made.reply.content[0].text, new RegExp(`\\ntell them: Your slate is ready: ${url}\\. It is private for now\\. I can make an invite link for your team\\.\\n`))
  const project = await callTool({ name: 'import_mermaid', args: { mermaid: 'mindmap\n  root', projectId: 'p1' }, result: saved({ shareId: 'abc123', url }, 'slates.importMermaid') })
  assert.match(project.reply.content[0].text, new RegExp(`\\ntell them: Your slate is ready: ${url}\\. People in the project can open it\\.\\n`))
  // drawn beside what an existing slate holds: no claim about who can open it
  const beside = await callTool({ name: 'import_mermaid', args: { mermaid: 'mindmap\n  root', shareId: 'abc123' }, result: saved({ shareId: 'abc123', url }, 'slates.importMermaid') })
  assert.match(beside.reply.content[0].text, new RegExp(`\\ntell them: Open the slate here: ${url}\\.\\n`))
  // a read/write connection: the person's Share step, never an invite the agent cannot make
  const readWrite = await callTool({ name: 'create_slate', args: { brief: 'x' }, result: saved({ shareId: 'abc123', url }), scopes: ['slates:read', 'slates:write'] })
  assert.match(readWrite.reply.content[0].text, /\ntell them: Your slate is ready: .*\. It is private for now\. To bring your team in, press Share on it and copy the link\.\n/)
})

test('directory /mcp/apps: the tell line is in the result text; its structuredContent stays lean (status and result)', async () => {
  const { reply, listed } = await callTool({ profile: 'directory', name: 'create_slate', args: { kind: 'diagram', brief: 'Flow:\na -> b' }, result: saved({ shareId: 'abc123', url }) })
  assert.match(reply.content[0].text, /\ntell them: Your slate is ready: .*It is private for now\./)
  assert.deepEqual(Object.keys(reply.structuredContent), ['status', 'result'])
  // the directory's tools are untouched (names, schemas and descriptions: the connector is under review); only result text changed
  assert.ok(listed.some((t) => t.name === 'create_slate'))
  for (const t of listed) assert.doesNotMatch(JSON.stringify(t), /tell them|It is private/)
})

// ---------------------------------------------------------------- (2) the link opened signed out

test('noAccessFor: signed out (or a guest), sign in and come back to the slate; signed in, home as before', () => {
  assert.deepEqual(noAccessFor({ signedIn: false, shareId: 'abc123' }), {
    place: '/login?slate=abc123', title: NO_ACCESS_TITLE, message: NO_ACCESS_SIGNED_OUT_MESSAGE, action: 'Sign in',
  })
  assert.deepEqual(noAccessFor({ signedIn: true, shareId: 'abc123' }), { place: '/', title: NO_ACCESS_TITLE, message: NO_ACCESS_MESSAGE, action: 'OK' })
  // an id that is not a share id never rides along
  assert.equal(noAccessFor({ signedIn: false, shareId: '../x?y' }).place, '/login')
  assert.equal(noAccessFor({}).place, '/login')
  // a private slate and a missing one are answered alike, and the invite-link way stays for a teammate
  assert.match(NO_ACCESS_SIGNED_OUT_MESSAGE, /or it no longer exists/)
  assert.match(NO_ACCESS_SIGNED_OUT_MESSAGE, /If it is yours or shared with you, sign in to open it\./)
  assert.match(NO_ACCESS_SIGNED_OUT_MESSAGE, /ask them for an invite link: they press Share on the slate and copy the link/)
})

test('sign-in comes back to the slate (?slate=), remembered for a login link; anything else still goes home', () => {
  assert.equal(loginDestination(new URLSearchParams('slate=abc123')), '/canvas/abc123')
  assert.equal(loginDestination(new URLSearchParams('slate=a_b-C9')), '/canvas/a_b-C9')
  for (const bad of ['slate=', 'slate=..%2Fx', 'slate=a%3Fb', `slate=${'a'.repeat(81)}`])
    assert.equal(loginDestination(new URLSearchParams(bad)), '/', bad)
  // a new account made from that sign-in page goes there too (it is the slate's own answer then)
  assert.equal(signupReturn(new URLSearchParams('slate=abc123')), '/canvas/abc123')
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  rememberLoginReturn(storage, '/canvas/abc123', 1000)
  assert.equal(recalledLoginReturn(storage, 2000), '/canvas/abc123')
  rememberLoginReturn(storage, '/canvas/abc123?x=1', 1000)
  assert.equal(recalledLoginReturn(storage, 2000), '/')
})

test('the canvas leaves a slate it may not open through noAccessFor, a guest counted as signed out', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  const leave = canvas.slice(canvas.indexOf('async function leaveWithoutAccess()'), canvas.indexOf('const mayManageNow'))
  assert.match(leave, /const told = noAccessFor\(\{ signedIn: Boolean\(Meteor\.userId\(\) && !Meteor\.user\(\)\?\.isAnonymous\), shareId: id \}\)/)
  assert.match(leave, /history\(told\.place\)/)
  assert.match(leave, /actionItems: \[\.\.\.\(waits \? \[\{ label: 'Not now', return: false \}\] : \[\]\), \{ label: told\.action, return: true \}\]/)
  assert.doesNotMatch(canvas, /history\(Meteor\.user\(\) \? '\/' : '\/login'\)/)
})
