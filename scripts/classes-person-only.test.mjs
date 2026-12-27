// Class sign-in cards and class codes are made by a person, and a person deletes a student from a roster (actions/
// rosters.mjs, personOnly). Every token is answered 403 person_required on every surface: a typed MCP tool, exec, the HTTP
// API and a script on the person's machine, whatever its permissions. The person's own calls (the Classes page's methods)
// make them, and a class an agent adds waits for its teacher to make its code.
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import express from 'express'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { DIRECTORY_TOOLS } from '../web/app/server/mcp/directory.mjs'
import { mountMcp } from '../web/app/server/mcp/endpoint.mjs'
import { DEFAULT_SCOPES, DIRECTORY_SCOPES, UPDATE_SCOPES } from '../web/app/server/oauth/core.mjs'
import { AUTOMATION_SCOPES } from '../web/app/server/oauth/integrations.mjs'
import { VIEWER_SCOPES } from '../web/app/server/oauth/viewer.mjs'
import { RECIPE_SCOPES } from '../enterprise/server/recipes/principal.mjs'
import { tokenPermissions } from '../web/app/imports/api/common/token-permissions.mjs'
import { createRosterService } from '../web/app/server/roster/service.mjs'
import { readClassLink, rosterStudentLine } from '../web/app/imports/ui/classes/school-signin.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { byName, memoryCollection } from './fixtures/roster/memory-store.mjs'

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
}
const ORIGIN = 'https://app.slatebox.test'
const CONFIRMED = 'cf_' + 'a'.repeat(24)

function rosterWorld() {
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs'].map((name) => [name, memoryCollection()]))
  const deleted = []
  const io = {
    newId: () => `id${(ids += 1)}`, now: () => Date.UTC(2026, 11, 21), audit: async () => {}, adminClaim: 'admin-claim', codeKey: 'test-code-key',
    origin: () => ORIGIN, endSessions: async () => {}, endNamedAccess: async () => {}, membershipStarting: async () => {}, seal: (_owner, text) => ({ sealed: text }), open: (_owner, cipher) => cipher.sealed,
    async createAccount({ first, last, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: [], ...(classroom && { classroom }), createdByRoster: true })
      return _id
    },
    readers: {}, isServerAdmin: async () => false, readPhoto: async () => ({ people: [] }), deleteProject: async () => {}, copySlate: async () => {},
    async deleteAccount(userId) { deleted.push(userId); await stores.users.deleteOne({ _id: userId }) },
  }
  return { stores, deleted, service: createRosterService({ stores: { collection: byName(), ...stores }, io }) }
}

async function setup(t) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } })
  t.after(() => world.close())
  const roster = rosterWorld()
  world.deps.rosters = roster.service
  await roster.stores.users.insertOne({ _id: 'owner', profile: { firstName: 'Ada', lastName: 'L' }, emails: [{ address: 'ada@example.test', verified: true }] })
  const person = principalFromUser({ _id: 'owner' }, API_TOKEN_SCOPES)
  const as = async (action, input) => (await world.registry.run(person, action, input)).body
  const made = await as('classes.create', { name: 'Art', namesText: 'Ann Bee\nBo Cole', ages: '13+' })
  const row = await roster.stores.classes.findOne({ _id: made.classId })
  const call = await world.serve(t)
  const app = express()
  mountMcp(app, {
    express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest), authenticate: world.authenticate, appOrigin: ORIGIN, version: '1.0',
    directory: { authenticate: world.authenticate, resourceMetadata: `${ORIGIN}/.well-known/oauth-protected-resource/mcp/apps` },
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  const connect = async (token, path) => {
    const client = new Client({ name: 'test', version: '1.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(base + path), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    t.after(() => client.close())
    return client
  }
  const classId = made.classId
  const connectionId = row.connectionId
  const studentId = row.studentIds[0]
  const calls = [
    { tool: 'print_sign_in_cards', action: 'classes.cards', args: { classId }, method: 'POST', path: `/api/v1/classes/${classId}/cards`, body: {}, says: /^Only a person can make sign-in cards, in Slatebox: .*Classes page/ },
    { tool: 'print_sign_in_cards', action: 'classes.cards', args: { classId, studentId }, method: 'POST', path: `/api/v1/classes/${classId}/cards`, body: { studentId }, says: /^Only a person can make sign-in cards/ },
    { tool: 'new_class_code', action: 'classes.rotateCode', args: { classId }, method: 'POST', path: `/api/v1/classes/${classId}/code`, body: {}, says: /^Only a person can make a class code, in Slatebox: .*Classes page/ },
    { tool: 'delete_roster_student', action: 'rosters.deleteStudent', args: { connectionId, studentId }, method: 'DELETE', path: `/api/v1/rosters/${connectionId}/students/${encodeURIComponent(studentId)}`, says: /^Only a person can delete a student for good, in Slatebox\. .*Classes page/ },
  ]
  // the class's rows: its code, each student's card, who is deleted
  const kept = async () => JSON.stringify([await roster.stores.classes.find({}).toArray(), await roster.stores.identities.find({}).toArray(), roster.deleted])
  return { world, roster, as, made, calls, call, connect, kept, connectionId, studentId, person }
}

test('sign-in cards, class codes and deleting a student are a person\'s: every token is refused on every surface', async (t) => {
  const w = await setup(t)
  const before = await w.kept()
  const same = async (where) => assert.equal(await w.kept(), before, `${where}: nothing changed`)
  const tokens = [['every permission', (await w.world.mint([...API_TOKEN_SCOPES])).token], ['classes only', (await w.world.mint(['classes:read', 'classes:write'])).token], ['few', (await w.world.mint(['slates:read'])).token]]
  for (const [kind, token] of tokens) {
    for (const path of ['/mcp', '/mcp?tools=all']) {
      const client = await w.connect(token, path)
      for (const { tool, action, args, says } of w.calls) {
        const code = `return await slatebox.${action}(${JSON.stringify(args)})`
        for (const [name, given] of [[tool, args], [tool, { ...args, confirm: CONFIRMED }], ['exec', { intent: 'For the class', code }]]) {
          const where = `${kind}, ${path}, ${name === 'exec' ? code : name}`
          const answer = await client.callTool({ name, arguments: given })
          assert.equal(answer.isError, true, where)
          if (given.confirm) continue
          const { error, status } = answer.structuredContent
          assert.deepEqual([status, error.status, error.code], ['failed', 403, 'person_required'], where)
          assert.match(error.message, says, where)
        }
        await same(`${kind}, ${path}, ${tool}`)
      }
    }
    for (const { action, args, method, path, body, says } of w.calls) {
      const code = `return await slatebox.${action}(${JSON.stringify(args)})`
      const local = {
        'slatebox-exec-id': randomUUID(), 'slatebox-exec-key': randomBytes(16).toString('hex'), 'slatebox-exec-call': '1',
        'slatebox-exec-code-sha256': createHash('sha256').update(code).digest('hex'), 'slatebox-exec-mode': 'save', 'slatebox-exec-intent': 'For%20the%20class',
      }
      for (const [how, options] of [['plain', {}], ['with a confirmation', { headers: { 'slatebox-confirm': CONFIRMED } }], ['with a key', { key: 'k' + randomBytes(8).toString('hex') }], ['a local script', { headers: local }]]) {
        const where = `${kind}, ${method} ${path}, ${how}`
        const answer = await w.call(path, { method, token, ...(body && { body }), ...options })
        assert.deepEqual([answer.status, answer.body.error?.code], [403, 'person_required'], where)
        assert.match(answer.body.error.message, says, where)
        await same(where)
      }
    }
  }
  const apps = await w.connect(tokens[0][1], '/mcp/apps')
  const names = DIRECTORY_TOOLS.map((tool) => tool.name)
  for (const { tool, args } of w.calls) {
    assert.ok(!names.includes(tool), tool)
    assert.equal((await apps.callTool({ name: tool, arguments: args })).isError, true, tool)
  }
  await same('/mcp/apps')
})

test('a class an agent adds has no code until its teacher makes one; the teacher\'s own class is given its code', async (t) => {
  const w = await setup(t)
  assert.match(w.made.code, /^[2-9A-Z]{3}-[2-9A-Z]{3}$/)
  assert.ok(w.made.link)
  const { token } = await w.world.mint(['classes:read', 'classes:write'])
  const plain = await w.call('/api/v1/classes', { method: 'POST', token, body: { name: 'Music', namesText: 'Cy Dunn', ages: '13+' } })
  const viaExec = await w.call('/api/v1/exec', { method: 'POST', token, body: { intent: 'Add a class', code: 'return await slatebox.classes.create({ name: "Drama", namesText: "Di Eng", ages: "13+" })' } })
  for (const [where, made] of [['API', plain.body], ['exec', viaExec.body.result]]) {
    assert.ok(made.classId, `${where}: ${JSON.stringify(made)}`)
    assert.equal(made.studentCount, 1, where)
    assert.deepEqual([made.hasCode, 'code' in made, 'link' in made], [false, false, false], where)
    const { code } = await w.as('classes.rotateCode', { classId: made.classId })
    assert.equal((await w.roster.service.lookupCode(code)).names.length, 1, where)
  }
})

test('the teacher makes cards and a code, and a student signs in with each', async (t) => {
  const w = await setup(t)
  const { classId } = w.made
  const { className, cards } = await w.as('classes.cards', { classId })
  assert.deepEqual([className, cards.map((card) => card.name)], ['Art', ['Ann B.', 'Bo C.']])
  const at = new URL(cards[0].link)
  const { cardId, secret } = readClassLink(at.pathname, at.hash)
  assert.ok((await w.roster.service.signInWithCard({ cardId, secret })).userId)
  const again = await w.as('classes.cards', { classId, studentId: cards[0].studentId })
  assert.equal(again.cards.length, 1)
  // until the whole print is back the old card still works, beside the new one (a print that stops leaves a working card)
  assert.ok((await w.roster.service.signInWithCard({ cardId, secret })).userId, 'the old card works while the print is out')
  const fresh = readClassLink(new URL(again.cards[0].link).pathname, new URL(again.cards[0].link).hash)
  assert.ok((await w.roster.service.signInWithCard(fresh)).userId, 'the new card works at once')
  assert.equal((await w.as('classes.cardsPrinted', { classId, studentIds: [cards[0].studentId] })).replaced, 1)
  await assert.rejects(w.roster.service.signInWithCard({ cardId, secret }), /does not work/, 'a new card replaces the one before')
  assert.ok((await w.roster.service.signInWithCard(fresh)).userId)
  assert.equal((await w.as('classes.cardsPrinted', { classId, studentIds: [cards[0].studentId] })).replaced, 0, 'said twice, nothing more')
  // "No", as the page says it (one action, answer no): the print's new card stops, the card that works stays
  const lost = await w.as('classes.cards', { classId, studentId: cards[0].studentId, answerFirst: true })
  assert.equal(lost.asks, true)
  await assert.rejects(w.as('classes.cards', { classId, studentId: cards[0].studentId, answerFirst: true }), (error) => error.status === 409 && error.code === 'print_open' && error.details?.printId === lost.printId && error.message.includes(lost.printId), 'the next print waits for the answer, which names the print (in details too)')
  await assert.rejects(w.as('classes.cardsPrinted', { classId, answer: 'no' }), (error) => error.status === 400, 'no names a print')
  assert.equal((await w.as('classes.cardsPrinted', { classId, printId: lost.printId, answer: 'no' })).dropped, 1)
  const lostCard = readClassLink(new URL(lost.cards[0].link).pathname, new URL(lost.cards[0].link).hash)
  await assert.rejects(w.roster.service.signInWithCard(lostCard), /does not work/, 'the card from a print that did not come back')
  assert.ok((await w.roster.service.signInWithCard(fresh)).userId, 'the card that works stays')
  const { code } = await w.as('classes.rotateCode', { classId })
  assert.ok((await w.roster.service.claimSeat({ code, studentId: cards[1].studentId })).userId)
})

test('whoever oversees a roster finds its students by name and deletes one; nobody else, and no token, reads the list', async (t) => {
  const w = await setup(t)
  const list = (q) => w.as('rosters.students', { connectionId: w.connectionId, ...(q && { q }) })
  assert.deepEqual((await list()).students.map(({ name, classes }) => [name, classes]), [['Ann B.', ['Art']], ['Bo C.', ['Art']]])
  assert.deepEqual([(await list(' ANN ')).total, (await list('zed')).total], [1, 0])
  const card = (await w.as('classes.cards', { classId: w.made.classId, studentId: w.studentId })).cards[0]
  const at = new URL(card.link)
  const { cardId, secret } = readClassLink(at.pathname, at.hash)
  const { userId } = await w.roster.service.signInWithCard({ cardId, secret })
  // how many slates go with them, for the window that asks
  for (const _id of ['m1', 'm2']) await w.roster.stores.slates.insertOne({ _id, shareId: _id, userId, options: { name: 'Mine' } })
  assert.deepEqual((await list()).students.map((s) => [s.name, s.slates]), [['Ann B.', 2], ['Bo C.', 0]])
  assert.deepEqual(await w.as('rosters.deleteStudent', { connectionId: w.connectionId, studentId: w.studentId }), { deleted: true, mode: 'save' })
  assert.deepEqual(w.roster.deleted, [userId])
  assert.deepEqual((await list()).students.map((s) => s.name), ['Bo C.'])
  await assert.rejects(w.roster.service.signInWithCard({ cardId, secret }), /does not work/)
  // more than a page of students: the first 50, and how many there are
  for (let i = 0; i < 60; i += 1) await w.roster.stores.identities.insertOne({ _id: `many${i}`, connectionId: w.connectionId, externalId: `m${i}`, role: 'student', first: `Kid${'abcdefghij'[Math.floor(i / 10)]}${'abcdefghij'[i % 10]}`, last: 'Z', grade: '9' })
  const many = await list('kid')
  assert.deepEqual([many.total, many.students.length, many.students[0].name, many.students[0].grade, many.students[0].classes], [60, 50, 'Kidaa Z.', '9', []])
  await w.roster.stores.users.insertOne({ _id: 'other', profile: {}, emails: [] })
  const other = principalFromUser({ _id: 'other' }, API_TOKEN_SCOPES)
  for (const [action, input] of [['rosters.students', { connectionId: w.connectionId }], ['rosters.deleteStudent', { connectionId: w.connectionId, studentId: 'm1' }]])
    await assert.rejects(w.world.registry.run(other, action, input), (error) => error.status === 404 || error.code === 'not_found', action)
  const agent = { ...w.person, kind: 'agent', tokenId: 't1', scopes: [...API_TOKEN_SCOPES] }
  await assert.rejects(w.world.registry.run(agent, 'rosters.students', { connectionId: w.connectionId }), (error) => error.status === 403)
  assert.equal(rosterStudentLine({ grade: '09', classes: ['Art', 'Music'], archived: true }), 'Grade 9 · Art, Music · Left the class')
  assert.equal(rosterStudentLine({}), 'Not in a class')
})

test('what is served stays the same: the three are in the client and the tools with the same principals, and the page\'s list is not', (t) => {
  const world = makeExecWorld()
  t.after(() => world.close())
  for (const [action, tool] of [['classes.cards', 'print_sign_in_cards'], ['classes.rotateCode', 'new_class_code'], ['rosters.deleteStudent', 'delete_roster_student']]) {
    const defined = world.registry.get(action)
    assert.deepEqual(defined.principals, ['person', 'agent'], action)
    assert.ok(defined.personOnly, action)
    assert.equal(world.exec.manifest.methods.find((method) => method.id === action).tool.name, tool)
  }
  assert.doesNotMatch(JSON.stringify(world.exec.manifest), /rosters\.students|personOnly/)
})

test('the class permission says what a token can do and what the person does, and is given only when it is asked for', async () => {
  const { explain } = tokenPermissions.find(({ scope }) => scope === 'classes:write')
  const [can, person, ...rest] = explain.split(/(?<=\.) /)
  assert.deepEqual(rest, [])
  assert.doesNotMatch(can, /card|code|delete/i)
  assert.match(person, /^Only you make sign-in cards or class codes, or delete a student for good\.$/)
  // the other explanations: a call is held until it is confirmed, a deleted slate goes to the trash
  const says = Object.fromEntries(tokenPermissions.map((p) => [p.scope, p.explain]))
  for (const scope of ['slates:share', 'projects:share']) assert.match(says[scope], /held until it is confirmed\.$/, scope)
  assert.match(says['slates:delete'], /^Move slates you own to the trash or restore them/)
  for (const [scope, words] of Object.entries(says)) assert.doesNotMatch(words, /for you to agree|asks you first|nothing else can delete/i, scope)
  // what a new connection, the app directories, an access update, an integration, the phone viewer and a recipe hold
  for (const [name, scopes] of Object.entries({ DEFAULT_SCOPES, DIRECTORY_SCOPES, UPDATE_SCOPES, AUTOMATION_SCOPES, VIEWER_SCOPES, RECIPE_SCOPES })) {
    assert.ok(scopes.length, name)
    assert.deepEqual(scopes.filter((scope) => scope.startsWith('classes:')), [], name)
  }
  const form = readFileSync(new URL('../web/app/imports/ui/components/profile/DeveloperAccess.jsx', import.meta.url), 'utf8')
  assert.match(form, /const \[scopes, setScopes\] = React\.useState\(\['slates:read', 'slates:write'\]\)/)
})
