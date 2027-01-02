// The hourly connector sweep (service.mjs sweep, wired in enterprise/server/meteor.js) revokes only
// true orphans. A connection the person made stays until they disconnect, its grant fails, or a
// documented retention rule ends it. Regression (2026-11-30): Linear, Vanta and compliance-tool
// sign-ins have no integration row, so the sweep revoked them a day after connecting unless a recipe
// was running for the person (Miro had the same bug, fixed in a5d3f13e).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/connector-sweep.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { createConnectorService, memoryStore, AGENT_LIMITS } from '../enterprise/server/service.mjs'
import { createAccountRecords, credentialKind, CLASSROOM_ACCOUNT_ADDRESS, EVIDENCE_PREFIX, LINEAR_ACCOUNT_ADDRESS, MIRO_ACCOUNT_ADDRESS, VANTA_ACCOUNT_ADDRESS } from '../enterprise/server/credential-accounts.mjs'
import { LINEAR_ADDRESS } from '../enterprise/server/linear/linear.mjs'
import { MIRO_ADDRESS } from '../enterprise/server/miro/miro.mjs'
import { VANTA_ADDRESS } from '../enterprise/server/vanta/vanta.mjs'
import { GOOGLE_ADDRESS } from '../enterprise/server/google/google.mjs'
import { SLACK_ADDRESS } from '../enterprise/server/slack/slack.mjs'
import { addressOf } from '../enterprise/server/evidence/service.mjs'
import { KEY_CONNECTORS } from '../enterprise/server/evidence/connectors/index.mjs'
import { KNOWN_PROVIDERS } from '../enterprise/server/oauth.mjs'

const HOUR = 3600000
const NOW = Date.UTC(2026, 10, 30, 12)
const old = new Date(NOW - 30 * 24 * HOUR) // connected a month ago
const fresh = new Date(NOW - 2 * HOUR) // within the day a sign-in has to finish

// Account stores shaped as meteor.js keeps them (linearAccounts/miroAccounts/vantaAccounts by userId,
// evidenceAccounts by `${userId}:${destination}`).
function rig({ inUse = async () => false } = {}) {
  const linear = new Map()
  const miro = new Map()
  const vanta = new Map()
  const evidence = new Map()
  const accounts = {
    linear: { get: async (userId) => linear.get(userId) || null },
    miro: { get: async (userId) => miro.get(userId) || null },
    vanta: { get: async (userId) => vanta.get(userId) || null },
    evidence: { get: async (userId, id) => evidence.get(`${userId}:${id}`) || null },
  }
  const integrations = memoryStore()
  const removed = []
  const vault = { available: () => true, remove: async (userId, address) => removed.push([userId, address]) }
  const service = createConnectorService({ vault, integrations, now: () => NOW })
  const hasAccount = createAccountRecords(accounts)
  const told = []
  const sweep = (rows) => service.sweep(async () => rows, { inUse, hasAccount, onRemoved: (row) => told.push(credentialKind(row.address)) })
  return { linear, miro, vanta, evidence, integrations, removed, told, sweep, accounts }
}

const integrationFor = (ownerId, address, extra = {}) => ({ _id: `i-${ownerId}-${address}`, ownerType: 'user', ownerId, address, status: 'active', ...extra })

test('the account addresses this file knows are the ones each service saves its sign-in under', () => {
  assert.equal(LINEAR_ACCOUNT_ADDRESS, LINEAR_ADDRESS)
  assert.equal(MIRO_ACCOUNT_ADDRESS, MIRO_ADDRESS)
  assert.equal(VANTA_ACCOUNT_ADDRESS, VANTA_ADDRESS)
  assert.equal(addressOf('drata'), EVIDENCE_PREFIX + 'drata')
  assert.equal(credentialKind(GOOGLE_ADDRESS), 'google')
  assert.equal(credentialKind(SLACK_ADDRESS), 'slack')
})

test('Linear: a connected person\'s sign-in is kept however old, with no recipe and no integration row', async () => {
  const r = rig()
  r.linear.set('ada', { _id: 'ada', ownerId: 'ada', status: 'active', connectedAt: old })
  assert.deepEqual(await r.sweep([{ ownerId: 'ada', address: LINEAR_ADDRESS, createdAt: old }]), { removed: 0 })
  assert.deepEqual(r.removed, [])
})

test('Linear: a sign-in whose grant failed (account row says needs_sign_in) is still the person\'s: kept for them to reconnect', async () => {
  const r = rig()
  r.linear.set('ada', { _id: 'ada', ownerId: 'ada', status: 'needs_sign_in' })
  assert.deepEqual(await r.sweep([{ ownerId: 'ada', address: LINEAR_ADDRESS, createdAt: old }]), { removed: 0 })
})

test('Miro: kept while its Miro account row is (the Miro sweep applies its 14-day rule)', async () => {
  const r = rig()
  r.miro.set('ada', { _id: 'ada', ownerId: 'ada', status: 'active' })
  assert.deepEqual(await r.sweep([{ ownerId: 'ada', address: MIRO_ADDRESS, createdAt: old }]), { removed: 0 })
})

test('Vanta: a connected person\'s sign-in is kept however old', async () => {
  const r = rig()
  r.vanta.set('ada', { _id: 'ada', ownerId: 'ada', status: 'active', region: 'us' })
  assert.deepEqual(await r.sweep([{ ownerId: 'ada', address: VANTA_ADDRESS, createdAt: old }]), { removed: 0 })
})

test('compliance tools: every evidence destination\'s key or sign-in is kept while its evidenceAccounts row is', async () => {
  const ids = KEY_CONNECTORS.map((c) => c.id)
  assert.ok(ids.length >= 10, 'every compliance tool is checked')
  const r = rig()
  for (const id of ids) r.evidence.set(`ada:${id}`, { _id: `ada:${id}`, ownerId: 'ada', destination: id, status: 'active' })
  const rows = ids.map((id) => ({ ownerId: 'ada', address: addressOf(id), createdAt: old }))
  for (const row of rows) assert.equal(credentialKind(row.address), 'evidence', row.address)
  assert.deepEqual(await r.sweep(rows), { removed: 0 })
  // Another person's account row does not keep this person's key.
  assert.deepEqual(await r.sweep([{ ownerId: 'sam', address: addressOf('drata'), createdAt: old }]), { removed: 1 })
  assert.deepEqual(r.removed, [['sam', addressOf('drata')]])
})

test('Google Drive and Slack: kept while their integration row is (made with the sign-in)', async () => {
  const r = rig()
  await r.integrations.insert(integrationFor('ada', GOOGLE_ADDRESS, { kind: 'google' }))
  await r.integrations.insert(integrationFor('ada', SLACK_ADDRESS, { kind: 'slack' }))
  // A Slack integration needing a new sign-in is still the person's connection.
  await r.integrations.insert(integrationFor('bo', SLACK_ADDRESS, { kind: 'slack', status: 'needs_sign_in' }))
  const rows = [GOOGLE_ADDRESS, SLACK_ADDRESS].map((address) => ({ ownerId: 'ada', address, createdAt: old })).concat({ ownerId: 'bo', address: SLACK_ADDRESS, createdAt: old })
  assert.deepEqual(await r.sweep(rows), { removed: 0 })
})

test('agent servers (GitHub, HubSpot, Asana, Box, Dropbox, Zoom, Microsoft, Salesforce, Notion, a pasted key, Cloud Connect): kept while the integration is', async () => {
  const r = rig()
  const addresses = Object.values(KNOWN_PROVIDERS).flatMap((p) => p.resources || []).concat('https://mcp.notion.com/mcp', 'https://key.example/mcp')
  assert.ok(addresses.length >= 8)
  for (const address of addresses) {
    assert.equal(credentialKind(address), 'mcp', address)
    await r.integrations.insert(integrationFor('ada', address))
  }
  assert.deepEqual(await r.sweep(addresses.map((address) => ({ ownerId: 'ada', address, createdAt: old }))), { removed: 0 })
})

test('true orphans are still swept: a sign-in never connected, and tokens left with no account record, of every kind', async () => {
  const r = rig()
  const rows = [
    { ownerId: 'ada', address: 'https://api.githubcopilot.com/mcp/', createdAt: old }, // signed in, never connected
    { ownerId: 'ada', address: 'https://mcp.hubspot.com', createdAt: new Date(NOW - 25 * HOUR) }, // a day and an hour
    { ownerId: 'ada', address: GOOGLE_ADDRESS, createdAt: old }, // its integration row gone
    { ownerId: 'ada', address: SLACK_ADDRESS, createdAt: old },
    { ownerId: 'ada', address: LINEAR_ADDRESS, createdAt: old }, // no linearAccounts row (a connect that never finished)
    { ownerId: 'ada', address: MIRO_ADDRESS, createdAt: old },
    { ownerId: 'ada', address: VANTA_ADDRESS, createdAt: old },
    { ownerId: 'ada', address: addressOf('drata'), createdAt: old },
  ]
  assert.deepEqual(await r.sweep(rows), { removed: rows.length })
  assert.deepEqual(r.removed, rows.map((row) => [row.ownerId, row.address]))
  assert.deepEqual(r.told.sort(), ['evidence', 'google', 'linear', 'mcp', 'mcp', 'miro', 'slack', 'vanta'])
})

test('a half-finished sign-in gets a day to finish; a missing date never counts as a day', async () => {
  const r = rig()
  const rows = [
    { ownerId: 'ada', address: 'https://mcp.asana.com', createdAt: fresh },
    { ownerId: 'ada', address: LINEAR_ADDRESS, createdAt: new Date(NOW - AGENT_LIMITS.orphanHours * HOUR) },
    { ownerId: 'ada', address: 'https://mcp.box.com' },
  ]
  assert.deepEqual(await r.sweep(rows), { removed: 0 })
})

test('disconnecting ends the account record, so tokens a disconnect left behind are swept', async () => {
  const r = rig()
  r.linear.set('ada', { _id: 'ada', ownerId: 'ada', status: 'active' })
  const rows = [{ ownerId: 'ada', address: LINEAR_ADDRESS, createdAt: old }]
  assert.deepEqual(await r.sweep(rows), { removed: 0 })
  r.linear.delete('ada')
  assert.deepEqual(await r.sweep(rows), { removed: 1 })
})

test('never revoked on doubt: an account lookup that fails, or a kind of sign-in not known here, is kept', async () => {
  const r = rig()
  r.accounts.linear.get = async () => {
    throw new Error('mongo down')
  }
  const rows = [{ ownerId: 'ada', address: LINEAR_ADDRESS, createdAt: old }, { ownerId: 'ada', address: 'newvendor://account', createdAt: old }]
  assert.equal(credentialKind('newvendor://account'), 'unknown')
  assert.deepEqual(await r.sweep(rows), { removed: 0 })
})

test('a recipe running for the person still keeps a sign-in that has no record (credential-users.mjs)', async () => {
  const r = rig({ inUse: async (row) => row.ownerId === 'ada' })
  assert.deepEqual(await r.sweep([{ ownerId: 'ada', address: 'https://mcp.zoom.us', createdAt: old }, { ownerId: 'sam', address: 'https://mcp.zoom.us', createdAt: old }]), { removed: 1 })
  assert.deepEqual(r.removed, [['sam', 'https://mcp.zoom.us']])
})

// Every address a service saves a sign-in under is a kind the sweep knows, so a new native
// connector cannot be revoked a day after connecting the way Linear and Miro were.
test('every sign-in address the vault is given is a kind credential-accounts.mjs knows', () => {
  const root = new URL('../enterprise/server/', import.meta.url).pathname
  const files = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.m?js$/.test(name)) files.push(path)
    }
  }
  walk(root)
  const schemes = new Set()
  for (const file of files) {
    for (const [, literal] of readFileSync(file, 'utf8').matchAll(/['`]([a-z][a-z0-9+.-]*:\/\/[^'`$]*)['`]/g)) {
      const scheme = literal.split('://')[0]
      if (!['http', 'https', 'ws', 'wss'].includes(scheme)) schemes.add(literal)
    }
  }
  const unknown = [...schemes].filter((address) => credentialKind(address) === 'unknown' && !address.endsWith('://'))
  assert.deepEqual(unknown, [], 'add a new native sign-in address to credential-accounts.mjs (its account record), or it is kept forever')
})

test('the server wires the account records into the hourly sweep, and no longer by a Miro-only exception', () => {
  const src = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  // Restated 2026-12-21 (Google Cloud and Azure): their cloudAccounts rows keep their sign-ins too.
  assert.match(src, /createAccountRecords\(\{ linear: linearAccountsStore, miro: miroAccountsStore, canva: canvaAccountsStore, microsoft: microsoftAccountsStore, vanta: vantaAccountsStore, evidence: evidenceAccountsStore, classroom: classroomAccountsStore, clouds: cloudAccountsStore \}\)/)
  assert.match(src, /service\.sweep\([^\n]*\{ inUse: credentialInUse, hasAccount: owned, onRemoved \}\)/)
  assert.doesNotMatch(src, /addCredentialUser\(async \(row\) => row\.address === MIRO_ADDRESS/)
})

// 2026-12-03 (Google Classroom): Drive and Classroom share one Google app, and Google ends the person's
// whole grant to it when any token is revoked. Sweeping (or disconnecting) one must not end the other.
test('Google Classroom: kept while its classroomLinks row is; an orphan is forgotten without revoking when Drive shares the grant', async () => {
  const links = new Map([['ada', { _id: 'ada' }]])
  const integrations = memoryStore()
  await integrations.insert(integrationFor('bo', GOOGLE_ADDRESS, { kind: 'google' }))
  const removed = []
  const vault = { available: () => true, remove: async (userId, address, options) => removed.push([userId, address, options?.revoke]) }
  const sharedGrant = async ({ ownerId, address }) => (address === CLASSROOM_ACCOUNT_ADDRESS ? Boolean(await integrations.findOne({ ownerId, address: GOOGLE_ADDRESS })) : false)
  const service = createConnectorService({ vault, integrations, now: () => NOW, sharedGrant })
  const hasAccount = createAccountRecords({ linear: { get: async () => null }, miro: { get: async () => null }, vanta: { get: async () => null }, evidence: { get: async () => null }, classroom: { get: async (userId) => links.get(userId) || null } })
  assert.equal(credentialKind(CLASSROOM_ACCOUNT_ADDRESS), 'classroom')
  const rows = ['ada', 'bo', 'cy'].map((ownerId) => ({ ownerId, address: CLASSROOM_ACCOUNT_ADDRESS, createdAt: old }))
  assert.deepEqual(await service.sweep(async () => rows, { hasAccount }), { removed: 2 })
  // ada still connected: kept; bo's orphan stands on Drive's grant: forgotten, not revoked; cy's: revoked
  assert.deepEqual(removed, [['bo', CLASSROOM_ACCOUNT_ADDRESS, false], ['cy', CLASSROOM_ACCOUNT_ADDRESS, true]])
})

test('a shared-grant lookup that fails never revokes (forgotten here only)', async () => {
  const removed = []
  const vault = { available: () => true, remove: async (userId, address, options) => removed.push([userId, address, options?.revoke]) }
  const service = createConnectorService({ vault, integrations: memoryStore(), now: () => NOW, sharedGrant: async () => { throw new Error('mongo down') } })
  assert.deepEqual(await service.sweep(async () => [{ ownerId: 'ada', address: GOOGLE_ADDRESS, createdAt: old }], { hasAccount: async () => false }), { removed: 1 })
  assert.deepEqual(removed, [['ada', GOOGLE_ADDRESS, false]])
})

test('the server tells the connector service when Drive and Classroom share a grant, for disconnect and the sweep', () => {
  const src = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  assert.match(src, /sharedGrant: async \(\{ ownerId, address \}\) => \{/)
  const service = readFileSync(new URL('../enterprise/server/service.mjs', import.meta.url), 'utf8')
  assert.match(service, /vault\.remove\(doc\.ownerId, doc\.address, \{ revoke: !shared \}\)/)
})

// speed P2-8 (2026-12-14): the hourly sweep read every MCP credential into memory with one find({}). It reads 500
// at a time in _id order now (paged-rows.mjs), and every read is bounded.
test('the credential sweep reads a page at a time: each read has a limit and starts after the last _id', async () => {
  const { pagedById, PAGE_ROWS } = await import('../enterprise/server/paged-rows.mjs')
  assert.equal(PAGE_ROWS, 500)
  const all = Array.from({ length: 1203 }, (_, i) => ({ _id: `c${String(i).padStart(5, '0')}`, ownerId: 'ada', address: `https://mcp.example${i}.com`, createdAt: old }))
  const reads = []
  const page = async (afterId, limit) => {
    reads.push([afterId, limit])
    return all.filter((row) => afterId === null || row._id > afterId).slice(0, limit)
  }
  const integrations = memoryStore()
  const removed = []
  const service = createConnectorService({ vault: { available: () => true, remove: async (userId, address) => removed.push(address) }, integrations, now: () => NOW })
  assert.deepEqual(await service.sweep(() => pagedById(page), { hasAccount: async () => false }), { removed: 1203 })
  assert.equal(removed.length, 1203)
  assert.deepEqual(reads, [[null, 500], ['c00499', 500], ['c00999', 500]])
  // a page exactly the limit long asks once more and stops on the empty page; a row-less store reads once
  reads.length = 0
  const exact = all.slice(0, 1000)
  const rows = []
  for await (const row of pagedById(async (afterId, limit) => { reads.push([afterId, limit]); return exact.filter((x) => afterId === null || x._id > afterId).slice(0, limit) })) rows.push(row)
  assert.equal(rows.length, 1000)
  assert.deepEqual(reads, [[null, 500], ['c00499', 500], ['c00999', 500]])
  reads.length = 0
  for await (const row of pagedById(async (afterId, limit) => { reads.push([afterId, limit]); return [] })) rows.push(row)
  assert.deepEqual(reads, [[null, 500]])
  // the Meteor side pages: no whole-collection fetch of the credentials
  const meteor = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  assert.doesNotMatch(meteor, /McpCredentials\.find\(\{\}/)
  assert.match(meteor, /service\.sweep\(\(\) => pagedById\(page\)/)
  assert.match(meteor, /sort: \{ _id: 1 \}, limit \}/)
})
