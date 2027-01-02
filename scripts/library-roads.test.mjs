// The library over every road into it: all kinds, all decisions, and the app, the API, a typed MCP tool and an exec script.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import express from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { mountDdp } from '../web/app/server/actions/ddp.mjs'
import { mountMcp } from '../web/app/server/mcp/endpoint.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { provenanceRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
}
// a clock that goes on: a decision and the answer to it are never the same moment
const clock = () => { let now = Date.parse('2026-12-31T12:00:00Z'); return () => (now += 50) }
const visitor = { kind: 'visitor', userId: null, scopes: [] }
const DECK = { _id: 'deck1', userId: 'owner', name: 'Tour', viewpoints: [{ nodeIds: ['a'] }, { nodeIds: ['b'] }], direction: { steps: [{}, {}] }, showNarrative: false, isPublished: true, isPublic: true }
const GOOD = 'Most knowledge workers are hybrid now', MISSES = 'Write to ada@example.com for the numbers'

async function setup(t) {
  const world = makeExecWorld({
    // the library's rules are asked here, not the runner's clock: on a machine at its limit a script can stand still for 2 s
    limits: { ...EXEC_LIMITS, idleMs: 20000 }, library: { now: clock(), infographics: () => true, latestPresentation: async () => DECK, publishedPresentation: async () => DECK, copyPresentation: async () => {} } })
  t.after(() => world.close())
  await world.libraryReady
  const node = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0, width: 200, height: 120 }, relationships: { associations: [] } })
  const slate = (shareId, words, options = {}) => world.slates.push({ _id: 'slate-' + shareId, shareId, userId: 'owner', lastSaved: 1000, nodes: words.map((text, i) => node('n' + i, text)), options: { name: 'Remote work', description: '', containerStyle: {}, ...options } })
  const infographic = () => ({ infographic: provenanceRecord({ content: structuredClone(REMOTE_WORK), look: { styleId: 'editorial', layout: 'stack', frame: 'portrait' } }) })
  slate('plain', ['Plan', 'Order flour'])
  slate('picture', ['62%', 'work from home'], infographic())
  slate('picture-2', ['62%', 'work from home'], infographic())
  slate('words', ['62%', 'work from home'])

  const person = (userId) => principalFromUser(world.users.docs.find((user) => user._id === userId) || { _id: userId }, API_TOKEN_SCOPES)
  const run = (who, id, input) => world.registry.run(typeof who === 'string' ? person(who) : who, id, input, { confirmed: true }).then((result) => result.body)
  const scopes = ['slates:read', 'slates:write', 'slates:share']
  const { token } = await world.mint(scopes)
  let methods
  mountDdp(world.registry, { defineMethods: (defined) => (methods = defined), makeError: (code, reason, details) => Object.assign(new Error(reason), { code, details }), loadUser: async (id) => world.users.docs.find((user) => user._id === id) || null, scopes: API_TOKEN_SCOPES })
  const rest = await world.serve(t)
  const app = express()
  mountMcp(app, { express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest), authenticate: world.authenticate, appOrigin: 'https://app.slatebox.test', version: '1.0' })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const client = new Client({ name: 'test', version: '1.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
  t.after(() => client.close())

  // One call over a road; where the person is asked first, `asked` is what they read, and the yes is given.
  const asked = []
  const overMcp = async (name, args) => {
    let out = (await client.callTool({ name, arguments: args })).structuredContent
    if (out.status === 'confirmation_required') { asked.push(...out.confirmation.reasons); out = (await client.callTool({ name, arguments: { ...args, confirm: out.confirmation.id, idempotencyKey: out.idempotencyKey } })).structuredContent }
    assert.equal(out.status, 'completed', JSON.stringify(out.error || out))
    return out.result
  }
  const PATHS = { 'library.submit': () => '/api/v1/library/submissions', 'library.withdraw': (input) => `/api/v1/library/${input.itemId}/withdraw` }
  const TOOLS = { 'library.submit': 'submit_to_library', 'library.withdraw': 'withdraw_library_item' }
  const roads = {
    app: (id, input) => methods[id].call({ userId: 'owner' }, input),
    rest: async (id, input) => {
      const body = id === 'library.withdraw' ? {} : input
      let out = await rest(PATHS[id](input), { token, method: 'POST', key: randomUUID(), body })
      if (out.body.error?.code === 'confirmation_required') { asked.push(...out.body.error.details.reasons); out = await rest(PATHS[id](input), { token, method: 'POST', key: randomUUID(), body, headers: { 'slatebox-confirm': out.body.error.details.confirmationId } }) }
      assert.ok(out.status < 300, JSON.stringify(out.body))
      return out.body
    },
    mcp: (id, input) => overMcp(TOOLS[id], input),
    exec: (id, input) => overMcp('exec', { intent: 'Send or take back', code: `return await slatebox.${id}(${JSON.stringify(input)})` }),
  }
  const lists = async () => (await run(visitor, 'library.list', { origin: 'user' })).items.map((item) => item.id)
  const freshDay = () => world.library.counters.docs.splice(0)
  return { world, run, roads, asked, lists, freshDay }
}

const SOURCE = { slate: { kind: 'slate', shareId: 'plain' }, presentation: { kind: 'presentation', shareId: 'plain' }, infographic: { kind: 'slate', shareId: 'picture' }, copy: { kind: 'slate', shareId: 'picture' } }
const AT_ONCE = ['presentation', 'infographic', 'copy']
async function sent(env, kind, summary) {
  const { run } = env
  if (kind !== 'component') return { ...(await run('owner', 'library.submit', { ...SOURCE[kind], title: 'Remote work', summary })), input: SOURCE[kind] }
  const { shareId } = await run('owner', 'library.branch', { itemId: 'retro' })
  const { itemId } = await run('owner', 'library.saveDraft', { shareId, title: 'Team retro', summary: 'Went well, change, try' })
  await run('owner', 'library.submit', { kind: 'component', itemId })
  return { itemId, input: { kind: 'component', itemId } }
}
// Each leaves the item as the administrator's decision leaves it; public before it wherever the kind can be.
const DECISIONS = {
  'taken out': async (env, kind) => {
    const one = await sent(env, kind, GOOD)
    if (!AT_ONCE.includes(kind)) { await env.run('admin', 'library.review.open', { itemId: one.itemId }); await env.run('admin', 'library.review.approve', { itemId: one.itemId }) }
    assert.ok((await env.lists()).includes(one.itemId))
    await env.run('admin', 'library.review.unpublish', { itemId: one.itemId, message: 'Not this one' })
    return one
  },
  'turned down': async (env, kind) => {
    const one = await sent(env, kind, MISSES)
    await env.run('admin', 'library.review.open', { itemId: one.itemId })
    await env.run('admin', 'library.review.reject', { itemId: one.itemId, message: 'Not this one' })
    return one
  },
  'asked to change': async (env, kind) => {
    const one = await sent(env, kind, MISSES)
    await env.run('admin', 'library.review.open', { itemId: one.itemId })
    await env.run('admin', 'library.review.requestChanges', { itemId: one.itemId, message: 'Not yet' })
    return one
  },
  'link only': async (env, kind) => {
    const one = await sent(env, kind, MISSES)
    await env.run('admin', 'library.review.feature', { itemId: one.itemId, action: 'keep_link_only', message: 'Not this one' })
    return one
  },
}

for (const kind of ['slate', 'presentation', 'infographic', 'component', 'copy']) {
  for (const decision of Object.keys(DECISIONS)) {
    // only what is published at once is ever link only
    if (decision === 'link only' && !AT_ONCE.includes(kind)) continue
    for (const road of ['app', 'rest', 'mcp', 'exec']) {
      test(`${kind}, ${decision}, over ${road}`, async (t) => {
        const env = await setup(t)
        const one = await DECISIONS[decision](env, kind)
        const call = env.roads[road]
        const open = (itemId) => env.run(visitor, 'library.get', { itemId }).then(() => true, () => false)
        const byLink = decision === 'link only' || (AT_ONCE.includes(kind) && decision !== 'taken out')
        const words = kind === 'component' ? {} : { title: 'Remote work', summary: GOOD }
        // a copy: the same board on another slate, sent as something new
        const input = kind === 'copy' ? { ...one.input, shareId: 'picture-2' } : one.input
        const holds = async (answer, step) => {
          assert.deepEqual(await env.lists(), [], `${step}: nothing is listed`)
          assert.ok(['submitted'].includes(answer.reviewStatus), `${step}: it waits for an administrator, not ${answer.status} ${answer.reviewStatus}`)
          assert.equal(await open(answer.itemId), byLink, `${step}: who can open it`)
        }
        const again = await call('library.submit', { ...input, ...words })
        await holds(again, 'sent again')
        // taken back and sent once more
        await call('library.withdraw', { itemId: again.itemId })
        assert.deepEqual(await env.lists(), [])
        env.freshDay()
        await holds(await call('library.submit', { ...input, ...words }), 'taken back, sent again')
        // the same slate as the kinds that are public at once
        if (kind !== 'component') {
          env.freshDay()
          for (const other of [{ kind: 'presentation', shareId: input.shareId }, ...(input.shareId === 'plain' ? [] : [{ kind: 'slate', shareId: input.shareId }])]) {
            if (other.kind === input.kind) continue
            await holds(await call('library.submit', { ...other, ...words }), `as a ${other.kind}`)
          }
        }
        // an administrator's yes, and only that, lists it
        await env.run('admin', 'library.review.open', { itemId: again.itemId })
        await env.run('admin', 'library.review.approve', { itemId: again.itemId })
        assert.deepEqual(await env.lists(), [again.itemId])
      })
    }
  }
}

// Public already, and then: what an administrator decided about something else of the same words, or about its own update.
const SAYS = {
  'taken out': (env, itemId) => env.run('admin', 'library.review.unpublish', { itemId, message: 'Not this one' }),
  'turned down': async (env, itemId) => { await env.run('admin', 'library.review.open', { itemId }); await env.run('admin', 'library.review.reject', { itemId, message: 'Not this one' }) },
  'asked to change': async (env, itemId) => { await env.run('admin', 'library.review.open', { itemId }); await env.run('admin', 'library.review.requestChanges', { itemId, message: 'Not yet' }) },
  'link only': (env, itemId) => env.run('admin', 'library.review.feature', { itemId, action: 'keep_link_only', message: 'Not this one' }),
}
const words = (env, shareId, text) => { env.world.slates.find((slate) => slate.shareId === shareId).nodes[0].options.text = text }
for (const updated of ['presentation', 'infographic']) {
  for (const about of ['the same slate as another kind', 'the same words on another slate', 'a slate with a review of its own', 'a smart component on it']) {
    for (const decision of Object.keys(SAYS)) {
      if (decision === 'link only' && /review of its own|component/.test(about)) continue
      for (const road of ['app', 'rest', 'mcp', 'exec']) {
        test(`${updated} in the library, ${about} ${decision}, over ${road}`, async (t) => {
          const env = await setup(t), call = env.roads[road]
          const input = { kind: updated === 'presentation' ? 'presentation' : 'slate', shareId: 'picture', title: 'Remote work', summary: GOOD }
          words(env, 'picture', '58%')
          const up = await call('library.submit', input)
          assert.equal(up.listing.state, 'listed')
          // the other one, and the decision about it
          let other
          if (about === 'a smart component on it') {
            const { shareId } = await env.run('owner', 'library.branch', { itemId: 'retro' })
            other = await env.run('owner', 'library.saveDraft', { shareId, title: 'Team retro', summary: 'Went well, change, try' })
            await env.run('owner', 'library.submit', { kind: 'component', itemId: other.itemId })
            env.world.slates.find((slate) => slate.shareId === 'picture').creative = structuredClone(env.world.slates.find((slate) => slate.shareId === shareId).creative)
          } else {
            const from = about === 'the same slate as another kind' ? 'picture' : 'picture-2'
            other = await env.run('owner', 'library.submit', about === 'a slate with a review of its own'
              ? { kind: 'slate', shareId: 'words', title: 'Notes', summary: GOOD }
              : { kind: updated === 'presentation' ? 'slate' : 'presentation', shareId: from, title: 'The other one', summary: decision === 'taken out' ? GOOD : MISSES })
            words(env, 'picture', '62%')
          }
          if (decision === 'taken out' && /review of its own|component/.test(about)) { await env.run('admin', 'library.review.open', { itemId: other.itemId }); await env.run('admin', 'library.review.approve', { itemId: other.itemId }) }
          await SAYS[decision](env, other.itemId)
          env.freshDay()
          const before = (await env.run(visitor, 'library.get', { itemId: up.itemId })).item.publishedVersion
          const holds = async (answer) => {
            assert.deepEqual([answer.status, answer.reviewStatus, answer.listing.state], ['published', 'submitted', 'in_review'])
            assert.equal(answer.listing.words, 'An administrator decided about this content before, so an administrator looks at this update first. What is public now stays as it is until then.')
            assert.ok((await env.lists()).includes(up.itemId), 'what was public stays up')
            assert.equal((await env.run(visitor, 'library.get', { itemId: up.itemId })).item.publishedVersion, before, 'and is the version from before')
            assert.equal((await env.run('owner', 'library.mine', {})).items.find((item) => item.id === up.itemId).waiting, answer.listing.words)
          }
          await holds(await call('library.submit', input))
          await call('library.withdraw', { itemId: up.itemId })
          assert.equal((await env.run('owner', 'library.mine', {})).items.find((item) => item.id === up.itemId).waiting, undefined)
          await holds(await call('library.submit', input))
          // indexed by an administrator meanwhile: the update still waits
          await env.run('admin', 'library.review.feature', { itemId: up.itemId, action: 'index' })
          assert.ok((await env.run('admin', 'library.review.queue', { status: 'waiting' })).items.some((item) => item.id === up.itemId))
          // turned down: it waits again; approved: it is public, and the same words are its author's own from then on
          await SAYS['turned down'](env, up.itemId)
          assert.ok((await env.lists()).includes(up.itemId))
          await holds(await call('library.submit', input))
          await env.run('admin', 'library.review.open', { itemId: up.itemId })
          await env.run('admin', 'library.review.approve', { itemId: up.itemId })
          assert.ok((await env.run(visitor, 'library.get', { itemId: up.itemId })).item.publishedVersion > before)
          env.freshDay()
          assert.equal((await call('library.submit', input)).listing.state, 'listed')
        })
      }
    }
  }
}

for (const road of ['rest', 'mcp', 'exec']) {
  test(`taking a public item out over ${road}: the person is asked first, and reads what it means`, async (t) => {
    const env = await setup(t)
    const one = await sent(env, 'presentation', GOOD)
    env.asked.length = 0
    assert.equal((await env.roads[road]('library.withdraw', { itemId: one.itemId })).status, 'unpublished')
    assert.deepEqual(env.asked.map((reason) => [reason.rule, reason.say]), [['removes', 'Take \u201cRemote work\u201d out of the library. Nobody finds it there any more, and its page stops opening. Copies people made stay theirs.']])
    const slate = await sent(env, 'slate', GOOD)
    env.asked.length = 0
    assert.equal((await env.roads[road]('library.withdraw', { itemId: slate.itemId })).status, 'draft')
    assert.deepEqual(env.asked, [], 'nobody sees it yet: not asked')
  })
}
