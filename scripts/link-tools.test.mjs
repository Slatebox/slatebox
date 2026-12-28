// The one setting for shared links on the agents' lists (settings.mcp.linkTools, SLATEBOX_LINK_TOOLS=1). Off, every list and
// instruction is what it was, and an answer carries the slate's links only once one for anyone is on; on, exactly the named
// tools, new words for the two exports, and the slate's links on what the listed tools answer. (server/mcp/link-tools.mjs;
// the lists' recorded hashes: mcp-lists-frozen.test.mjs)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/link-tools.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import express from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { enterpriseActions, fullRegistry } from './advertised-surface.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { ORIGIN, actionDeps, makeLinksWorld, makeSlate } from './shared-links-world.mjs'

const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { buildClientManifest, instructionsFor, listedManifest, listedTools, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { promotionalWords } = await import('../web/app/server/actions/agent-surface.mjs')
const { DIRECTORY_TOOLS, directoryTools } = await import('../web/app/server/mcp/directory.mjs')
const { DIRECTORY_LINK_TOOLS, LINK_TOOLS, WITH_LINKS, withLinkTools, withSlateLinks } = await import('../web/app/server/mcp/link-tools.mjs')
const { buildServerCard, mountMcp } = await import('../web/app/server/mcp/endpoint.mjs')
const { linkToolsOn } = await import('../web/app/imports/api/common/shared-links/flag.mjs')

const EDITIONS = { 'open source': () => [], Cloud: () => enterpriseActions('cloud') }
const toolsOf = (extraActions) => {
  const registry = createAppRegistry({ extraActions })
  return renderExecTool(listedManifest(buildClientManifest(registry), registry.turnedOn))
}
const names = (tools) => tools.map((tool) => tool.name)

test('it is off unless a server says so', () => {
  assert.equal(linkToolsOn({}, {}), false)
  assert.equal(linkToolsOn(undefined, undefined), false)
  for (const no of ['', '0', 'false', 'no', 'maybe']) assert.equal(linkToolsOn({ SLATEBOX_LINK_TOOLS: no }, { mcp: {} }), false, no)
  assert.equal(linkToolsOn({}, { mcp: { linkTools: 'yes' } }), false, 'only true')
  assert.equal(linkToolsOn({ SLATEBOX_LINK_TOOLS: '1' }, {}), true)
  assert.equal(linkToolsOn({}, { mcp: { linkTools: true } }), true)
  // read once, where the server mounts its lists, and no settings file turns it on
  assert.match(readFileSync('web/app/server/mcp/meteor.js', 'utf8'), /linkTools: linkToolsOn\(process\.env, Meteor\.settings\)/)
})

for (const [edition, extra] of Object.entries(EDITIONS))
  test(`on: exactly the named tools, and the same for both directories: ${edition}`, () => {
    const off = toolsOf(extra())
    const before = JSON.stringify(off)
    const on = withLinkTools(off)
    assert.equal(JSON.stringify(off), before, 'the lists it started from are left as they were')
    const added = (list) => names(list(on)).filter((name) => !names(list(off)).includes(name))
    assert.deepEqual(added((tools) => listedTools(tools, { typed: 'all' })).sort(), [...LINK_TOOLS].sort())
    assert.deepEqual(added((tools) => directoryTools(tools).map(({ served }) => served)), ['export_slate', 'export_presentation', 'get_slate_links', 'share_slate_link', 'turn_off_slate_link'])
    for (const typed of ['core', 'off']) assert.equal(JSON.stringify(listedTools(on, { typed })), JSON.stringify(listedTools(off, { typed })), typed)
    for (const typed of ['core', 'all', 'off']) assert.equal(instructionsFor(on, typed), instructionsFor(off, typed))
    // of the tools already listed, only the two exports change
    const changed = listedTools(on, { typed: 'all' }).filter((tool) => { const was = listedTools(off, { typed: 'all' }).find((one) => one.name === tool.name); return was && JSON.stringify(was) !== JSON.stringify(tool) })
    assert.deepEqual(names(changed).sort(), ['export_presentation', 'export_slate'])
    const listedBefore = directoryTools(off).map(({ served }) => served)
    assert.deepEqual(directoryTools(on).map(({ served }) => served).slice(0, DIRECTORY_TOOLS.length), listedBefore, 'the reviewed tools keep their words and their order')
  })

test('the words and the hints: plain, no exec, no promotion, a write says so', () => {
  const served = directoryTools(withLinkTools(renderExecTool(buildClientManifest(fullRegistry('cloud'))))).map(({ served: one }) => one)
  const by = Object.fromEntries(served.map((tool) => [tool.name, tool]))
  for (const { name, description } of DIRECTORY_LINK_TOOLS) {
    assert.deepEqual(promotionalWords(description), [], name)
    assert.doesNotMatch(JSON.stringify(by[name]), /\bexec\b|\bdescribe\b|slatebox\.\w+\.|\blinks\.\w+|\bAI\b/, name)
    assert.equal(by[name].annotations.title, by[name].title, name)
  }
  const hints = (name) => ['readOnlyHint', 'destructiveHint', 'openWorldHint'].map((hint) => by[name].annotations[hint])
  assert.deepEqual(hints('get_slate_links'), [true, false, false])
  assert.deepEqual(hints('share_slate_link'), [false, true, true])
  assert.deepEqual(hints('turn_off_slate_link'), [false, true, false])
  assert.equal(by.export_slate.annotations.readOnlyHint, false)
  assert.equal(by.export_presentation.annotations.readOnlyHint, false)
  assert.equal(by.list_shared_links, undefined, 'all of a person\'s links are never listed for the directories')
  for (const name of WITH_LINKS) assert.ok(by[name], `${name} is a listed tool`)
})

test('an answer that has no slate, was held, or whose links cannot be read is left as it was', async () => {
  const output = { status: 'completed', result: { shareId: 'plan' }, calls: [] }
  const read = async () => ({ links: [], say: 'Here.' })
  assert.deepEqual((await withSlateLinks('create_slate', {}, output, read)).result, { shareId: 'plan', links: [], say: 'Here.' })
  assert.deepEqual((await withSlateLinks('edit_slate', { shareId: 'plan' }, { ...output, result: { revision: 2 } }, read)).result, { revision: 2, links: [], say: 'Here.' })
  for (const [name, args, given] of [
    ['list_slates', {}, output], ['create_slate', {}, { ...output, status: 'confirmation_required' }], ['create_slate', {}, { ...output, result: 'cut' }],
    ['create_slate', {}, { ...output, result: {} }], ['create_slate', { shareId: '../x' }, { ...output, result: {} }],
  ]) assert.equal(await withSlateLinks(name, args, given, read), given)
  assert.equal(await withSlateLinks('create_slate', {}, output, async () => { throw new Error('no') }), output)
  // not listed: only a link that is on is said
  assert.equal(await withSlateLinks('create_slate', {}, output, async () => ({ links: [], say: 'Here.', link: null }), { listed: false }), output)
  assert.equal((await withSlateLinks('create_slate', {}, output, async () => ({ links: [], say: 'Here.', link: { linkId: 'x' } }), { listed: false })).result.say, 'Here.')
})

// What the model reads first, and passes on: the lines before the result itself.
const lead = (answer) => answer.content[0].text.split('\nresult: ')[0]
const FOR_THE_PERSON = 'for the person (put this in your reply as it is): '
/** One sentence for the person, the answer's own, and nothing beside it that sends them to the private slate. */
function oneSentence(answer, label) {
  const { say } = answer.structuredContent.result
  const said = lead(answer)
  assert.ok(say, label)
  assert.equal(said.split(say).length, 2, `${label}: its own sentence, once\n${said}`)
  assert.equal(said.split(FOR_THE_PERSON).length, 2, `${label}: one line for the person\n${said}`)
  assert.doesNotMatch(said.replace(say, ''), /\/canvas\/|open it in Slatebox|show them this link|tell them:|Open the slate here|share: /, label)
}

test('over the wire: a link that is on is in the answers either way, one that is not is not; on, the links in every answer and in what the model reads', { skip: mongoUnavailable() }, async (t) => {
  const links = await makeLinksWorld(t)
  const server = await links.server()
  const exec = makeExecWorld()
  t.after(() => exec.close())
  Object.assign(exec.deps, actionDeps(links, server))
  const { token } = await exec.mint(['slates:read', 'slates:write', 'slates:share'])
  const manifest = buildClientManifest(exec.registry)
  const common = {
    express, sdk: { Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema }, registry: exec.registry, manifest,
    tools: renderExecTool(manifest), authenticate: exec.authenticate, appOrigin: ORIGIN, version: '1.0', directory: {},
  }
  const at = async (options, path) => {
    const app = express()
    mountMcp(app, { ...common, ...options })
    const listening = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => listening.once('listening', resolve))
    t.after(() => new Promise((resolve) => listening.close(resolve)))
    const client = new Client({ name: 'test', version: '1.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${listening.address().port}${path}`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    t.after(() => client.close())
    return client
  }
  const get = { name: 'get_slate', arguments: { shareId: 'plan' } }
  const own = (await (await at({}, '/mcp')).callTool({ name: 'exec', arguments: { intent: 'Read', code: 'return await slatebox.slates.get({ shareId: "plan" })' } })).structuredContent.result
  for (const path of ['/mcp', '/mcp/apps']) {
    const off = await at({ linkTools: false }, path)
    const answer = await off.callTool(get)
    assert.deepEqual(answer.structuredContent.result, own, `${path}: only what the method answers`)
    assert.doesNotMatch(answer.content[0].text, /people_on_slate/)
    const on = await at({ linkTools: true }, path)
    const with_ = await on.callTool(get)
    const { links: rows, say, ...rest } = with_.structuredContent.result
    assert.deepEqual(rest, own)
    assert.deepEqual(rows.map((row) => row.label), ['Download PNG', 'Download PowerPoint', 'Present', 'Edit in Slatebox'])
    assert.match(say, /^\[Download PNG\]\(.*A link that anyone can open needs your OK\.$/)
    assert.ok(with_.content[0].text.includes(say.slice(0, 40)))
  }
  const closed = await at({ linkTools: false }, '/mcp/apps')
  for (const { name } of DIRECTORY_LINK_TOOLS) assert.match((await closed.callTool({ name, arguments: { shareId: 'plan' } })).content[0].text, /^unknown_tool/, name)
  // on: an agent asks, the person agrees, and only then is there a link
  const apps = await at({ linkTools: true }, '/mcp/apps')
  const held = await apps.callTool({ name: 'share_slate_link', arguments: { shareId: 'plan' } })
  assert.equal(held.structuredContent.status, 'confirmation_required')
  assert.equal(await links.db.collection('sharedLinks').countDocuments({}), 0)
  const { confirmation, idempotencyKey } = held.structuredContent
  assert.match(held.content[0].text, /Checkout architecture/, 'the question says what is shared')
  const shared = await apps.callTool({ name: 'share_slate_link', arguments: { shareId: 'plan', confirm: confirmation.id, idempotencyKey } })
  assert.match(shared.structuredContent.result.say, /Anyone with these links can open them until the link is turned off/)
  assert.match((await apps.callTool(get)).structuredContent.result.say, /\/s\//)
  oneSentence(shared, 'share_slate_link')
  // that link is on now: the listed tools say so on both addresses, by default, and list nothing new for it
  for (const path of ['/mcp', '/mcp/apps']) {
    const plainList = await at({}, path)
    const { links: rows, say, ...rest } = (await plainList.callTool(get)).structuredContent.result
    assert.deepEqual(rest, own, path)
    assert.match(say, /\/s\/[A-Za-z0-9]{22}/, path)
    assert.ok(rows.some((row) => row.access === 'anyone_with_link'), path)
    assert.deepEqual(names((await plainList.listTools()).tools).filter((name) => LINK_TOOLS.includes(name)), [], path)
    const { revision } = own.slate ?? own
    const edited = await plainList.callTool({ name: 'edit_slate', arguments: { shareId: 'plan', expectedRevision: revision, mode: 'preview', plan: { message: 'x', operations: [{ kind: 'add_nodes', count: 1, text: 'New' }] } } })
    if (!edited.isError) assert.match(edited.structuredContent.result.say ?? '', /\/s\//, `${path}: an edit`)
  }
  // the listed tools that save: the slate's links and one sentence, never two
  const createPrivateSlate = exec.deps.createPrivateSlate
  exec.deps.createPrivateSlate = async (input) => {
    const answer = await createPrivateSlate(input)
    await links.db.collection('slates').insertOne({ ...makeSlate(), _id: `made-${answer.body.shareId}`, shareId: answer.body.shareId })
    return answer
  }
  const made = await apps.callTool({ name: 'create_slate', arguments: { kind: 'diagram', brief: 'Flow:\nShop -> Bank' } })
  if (made.isError) assert.fail(made.content[0].text)
  oneSentence(made, 'create_slate')
  // taking the invitation back leaves the link for anyone on, and says so where the setting is on
  const revoke = { name: 'revoke_slate_invite', arguments: { shareId: 'plan', inviteId: 'a'.repeat(32) } }
  const everyTool = { typedTools: 'all' }
  const agreed = async (options) => {
    const client = await at({ ...everyTool, ...options }, '/mcp')
    const first = (await client.callTool(revoke)).structuredContent
    return (await client.callTool({ name: revoke.name, arguments: { ...revoke.arguments, confirm: first.confirmation.id, idempotencyKey: first.idempotencyKey } })).structuredContent.result
  }
  const said = await agreed({ linkTools: true })
  assert.equal(said.sharedLink.linkId, shared.structuredContent.result.link.linkId)
  assert.match(said.note, /that one is still on: turn_off_slate_link ends it\.$/)
  const byExec = await agreed({ linkTools: false })
  assert.equal(byExec.sharedLink.linkId, said.sharedLink.linkId)
  assert.match(byExec.note, /that one is still on: slatebox\.links\.turnOff\(\{ linkId \}\) in exec ends it\.$/)
  // turning it off: the question says what stops, the answer that it is off, and nothing sends them to the slate
  const turnOff = { name: 'turn_off_slate_link', arguments: { linkId: shared.structuredContent.result.link.linkId } }
  const asked = await apps.callTool(turnOff)
  assert.equal(asked.structuredContent.status, 'confirmation_required')
  assert.match(asked.content[0].text, /The link to "Checkout architecture" stops working for everyone who has it, with its files and presentation\. The slate stays\./)
  const off = await apps.callTool({ name: turnOff.name, arguments: { ...turnOff.arguments, confirm: asked.structuredContent.confirmation.id, idempotencyKey: asked.structuredContent.idempotencyKey } })
  oneSentence(off, 'turn_off_slate_link')
  assert.match(lead(off), /The link is off: it no longer opens for anyone/)
  assert.doesNotMatch(off.content[0].text, /https?:\/\//)
  assert.equal(await links.db.collection('sharedLinks').countDocuments({ on: true }), 0)

  // in exec the setting makes no difference: the same sentences, on both states
  for (const linkTools of [false, true]) {
    const client = await at({ linkTools }, '/mcp')
    const run = async (code) => {
      const call = { name: 'exec', arguments: { intent: 'Share it', code } }
      const first = await client.callTool(call)
      assert.equal(first.structuredContent.status, 'confirmation_required', first.content[0].text)
      return client.callTool({ name: 'exec', arguments: { ...call.arguments, confirm: first.structuredContent.confirmation.id, idempotencyKey: first.structuredContent.idempotencyKey } })
    }
    const answer = await run('return await slatebox.links.share({ shareId: "plan" })')
    oneSentence(answer, `exec links.share, ${linkTools}`)
    assert.match(lead(answer), /\/s\/[A-Za-z0-9]{22}/)
    // a script that does not return it is told where to read it, and is given no other address
    const bare = await client.callTool({ name: 'exec', arguments: { intent: 'Read', code: 'const { links } = await slatebox.links.get({ shareId: "plan" }); return links.length' } })
    assert.doesNotMatch(lead(bare), /\/canvas\//)
    const ended = await run(`return await slatebox.links.turnOff({ linkId: ${JSON.stringify(answer.structuredContent.result.link.linkId)} })`)
    oneSentence(ended, `exec links.turnOff, ${linkTools}`)
    assert.doesNotMatch(ended.content[0].text, /https?:\/\//)
  }
  // the server card says what /mcp lists
  assert.ok(names(buildServerCard({ ...common, tools: withLinkTools(common.tools), typedTools: 'all' }).tools).includes('share_slate_link'))
  assert.equal(names(buildServerCard({ ...common, typedTools: 'all' }).tools).includes('share_slate_link'), false)
})
