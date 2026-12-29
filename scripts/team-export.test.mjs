// Team "Export everything" and importing it as a new team (web/app/server/team-export):
// the archive (signed, checked, optionally encrypted, read as a stream within limits), what an
// export holds and never holds, the round trip into a new hidden team with new ids, a hostile
// archive, confirm, discard and the purge, the one-time addresses and who may use them, and the
// actions every surface calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import { projectWorld } from './project-test-stores.mjs'
import { Buffer } from 'node:buffer'
import { createRequire } from 'node:module'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import http from 'node:http'
import { gunzipSync, gzipSync } from 'node:zlib'
import express from 'express'
import { memoryCollection as teamCollection, memoryDb } from './team-export-store.mjs'
import { readArchive, writeArchive } from '../web/app/server/team-export/archive.mjs'
import { IDENTITY_FIELDS, LIMITS, NOT_IN_A_FILE, OPTION_FLAGS, OPTION_IDENTITY, SLATE_FLAGS, VERSION, contentHash, matchesContentHash, switchRulesOff } from '../web/app/server/team-export/format.mjs'
import { asVisitorsPlay, changedSincePublished, keepsForVisitors, publishedNow } from '../web/app/server/methods/published-deck.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter, isPublicEndpoint } from '../web/app/server/team-export/import-core.mjs'
import { createTeamTransfer, createTicketStore } from '../web/app/server/team-export/transfer.mjs'
import { mountTeamTransfer } from '../web/app/server/team-export/routes.mjs'
import { createPlaceholderInvite } from '../web/app/server/team-export/invite.mjs'
import { resolveSlateRole } from '../web/app/server/methods/slate-role.mjs'
import { classifyUpload } from '../web/app/server/common/upload-kinds.mjs'
import { citeWithPicture, pictureCreditOf } from '../web/app/imports/api/common/picture-credit.mjs'
import { originalOf, pictureOnly, withOriginal } from '../web/app/imports/api/common/design/cutout-address.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { LEFT_OUT } from '../web/app/imports/api/common/left-out.mjs'
import { OVER, UNDER } from './drawing-samples.mjs'
import { memoryCollection } from './sharing-test-stores.mjs'
import { catalog } from 'slateboxjs/catalog'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { storedDeck } from '../web/app/server/methods/hidden-decks.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
appRequire('slateboxjs/workshops/behaviour')
appRequire('slateboxjs/workshops/rules')
const { catalogPreset } = appRequire('slateboxjs/catalog')
const { validateWorkshop } = appRequire('slateboxjs/workshops/model')

const CLOUD = 'https://files.example.test'
const APP = 'https://app.example.test'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('picture bytes '.repeat(50))])
const id17 = (tag, n) => (tag + String(n).padStart(17, '0')).slice(-17).replace(/^./, tag[0])
const SECRETS = ['$2b$10$SECRETHASH', 'HASHEDLOGINSECRET', 'CIPHERSECRET', 'TOKENHASHSECRET', 'LINKKEYSECRET', 'sk-live-SECRET', 'STRIPESECRET']
const CLAIMS = ['admin', 'canViewUsers', 'canEditUsers', 'canAddUsers']

// Two teams on one server: Acme (alice, admin; bob) and Beta (carol, admin), and a server admin.
function seed() {
  const db = memoryDb()
  const files = new Map()
  const A = 'orgA0000000000001'
  const B = 'orgB0000000000001'
  const alice = id17('a', 1)
  const bob = id17('b', 1)
  const guest = id17('g', 1)
  const carol = id17('c', 1)
  const root = id17('r', 1)
  const aliceFile = `2026/11/01/u_${alice}_${id17('f', 1)}.png`
  const carolFile = `2026/11/01/u_${carol}_${id17('f', 2)}.png`
  files.set(aliceFile, PNG)
  files.set(carolFile, Buffer.concat([PNG, Buffer.from('beta')]))
  const board = catalogPreset('now-next-later')
  const rows = {
    organizations: [
      { _id: A, name: 'Acme', createdOn: 1, stripeCustomerId: 'STRIPESECRET' },
      { _id: B, name: 'Beta', createdOn: 2 },
    ],
    users: [
      { _id: alice, orgId: A, isOrgOwner: true, emails: [{ address: 'alice@acme.test', verified: true }], profile: { firstName: 'Alice', lastName: 'A' }, services: { password: { bcrypt: '$2b$10$SECRETHASH' }, resume: { loginTokens: [{ hashedToken: 'HASHEDLOGINSECRET' }] } } },
      { _id: bob, orgId: A, emails: [{ address: 'bob@acme.test', verified: false }], profile: { firstName: 'Bob', lastName: 'B' } },
      { _id: guest, orgId: A, isAnonymous: true, profile: { firstName: 'Guest' } },
      { _id: carol, orgId: B, isOrgOwner: true, emails: [{ address: 'carol@beta.test', verified: true }], profile: { firstName: 'Carol', lastName: 'C' } },
      { _id: root, emails: [{ address: 'root@server.test', verified: true }], profile: { firstName: 'Root' } },
    ],
    permissions: [
      { _id: 'p1', userId: alice, orgId: A, claimId: 'admin' },
      { _id: 'p2', userId: bob, orgId: A, claimId: 'canViewUsers' },
      { _id: 'p3', userId: carol, orgId: B, claimId: 'admin' },
      { _id: 'p4', userId: root, claimId: 'uberMensch' },
      { _id: 'p5', userId: alice, orgId: A, claimId: 'uberMensch' },
    ],
    slates: [
      {
        _id: 'slateA1', shareId: 'aaaa000001', userId: alice, orgId: A, isTemplate: true, revision: 7,
        options: { id: 'slateA1', name: 'Roadmap', isPublic: true, isPrivate: false, isUnlisted: false, isTemplate: true, templateApproved: true },
        nodes: [
          { options: { id: 'n1', text: 'Ship it', image: `${CLOUD}/${aliceFile}` } },
          { options: { id: 'n2', text: 'See notes', link: `${APP}/canvas/aaaa000002` } },
        ],
        creative: { model: board, revision: 3 },
      },
      {
        _id: 'slateA2', shareId: 'aaaa000002', userId: bob, orgId: A,
        options: { id: 'slateA2', name: 'Notes', isPrivate: true },
        nodes: [{ options: { id: 'n3', text: 'Borrowed picture', image: `${CLOUD}/${carolFile}` } }],
      },
      {
        _id: 'slateB1', shareId: 'bbbb000001', userId: carol, orgId: B,
        options: { id: 'slateB1', name: 'Beta secret plans', isPrivate: true },
        nodes: [{ options: { id: 'n9', text: 'Beta only', image: `${CLOUD}/${carolFile}` } }],
      },
    ],
    snapshots: [
      { _id: 'v1', slateId: 'slateA1', userId: alice, snapshot: JSON.stringify({ image: `${CLOUD}/${aliceFile}` }), created: new Date(1000) },
      // (Slatebox saved this one by itself)
      { _id: 'v-auto', slateId: 'slateA1', kept: 'auto', ownerId: alice, projectId: null, snapshot: JSON.stringify({ nodes: [] }), created: new Date(2000) },
      { _id: 'v2', slateId: 'slateB1', userId: carol, snapshot: 'beta version', created: new Date(1000) },
    ],
    events: [{ _id: 'slateA1:7', slateId: 'slateA1', revision: 7, at: Date.now() }],
    comments: [
      { _id: 'c1', slateId: 'slateA1', nodeId: 'n1', text: 'Looks good', createdByUserId: bob, mentionedTeamMembers: [alice], resolved: false },
      { _id: 'c2', slateId: 'slateB1', nodeId: 'n9', text: 'Beta secret comment', createdByUserId: carol },
    ],
    presentations: [{ _id: 'pr1', slateShareId: 'aaaa000001', userId: alice, orgId: A, isPublic: true, isPublished: true, name: 'Roadmap talk' }],
    presentationChats: [{ _id: 'pc1', slateShareId: 'aaaa000001', userId: alice, prompt: { role: 'user', content: 'make a deck' } }],
    slateAccess: [
      { _id: 'g1', slateId: 'slateA1', type: 'public', slateAccessPermissionId: 'READ', accessKey: 'LINKKEYSECRET1' },
      { _id: 'g2', slateId: 'slateA2', type: 'private', userId: alice, slateAccessPermissionId: 'EDIT', accessKey: 'LINKKEYSECRET2' },
      { _id: 'g3', slateId: 'slateB1', type: 'private', userId: carol, slateAccessPermissionId: 'EDIT', accessKey: 'LINKKEYSECRET3' },
    ],
    orgSettings: [{ _id: 's1', orgId: A, type: 'branding', primary: '#123456' }],
    providerKeys: [
      { _id: 'k1', ownerType: 'org', ownerId: A, provider: 'openai-compatible', name: 'ours', baseUrl: 'https://llm.example.com/v1', model: 'm1', cipher: 'CIPHERSECRET', last4: 'abcd' },
      { _id: 'k2', ownerType: 'org', ownerId: A, provider: 'openai-compatible', name: 'office', baseUrl: 'https://10.0.0.5/v1', cipher: 'CIPHERSECRET' },
      { _id: 'k3', ownerType: 'org', ownerId: B, provider: 'deepinfra', name: 'beta-key', cipher: 'CIPHERSECRET' },
    ],
    aiChoices: [{ _id: 'org:' + A, use: { chat: 'team:ours', generation: 'team:office', vision: 'builtin' } }],
    apiTokens: [
      { _id: 't1', userId: alice, name: 'CI bot', prefix: 'abcd1234', tokenHash: 'TOKENHASHSECRET', scopes: ['slates:read'], createdAt: 5, revokedAt: null },
      { _id: 't2', userId: alice, name: 'old', tokenHash: 'TOKENHASHSECRET', scopes: ['slates:read'], createdAt: 4, revokedAt: 6 },
    ],
  }
  for (const [name, list] of Object.entries(rows)) for (const row of list) db[name].rows.set(row._id, structuredClone(row))
  return { db, files, A, B, alice, bob, carol, root, aliceFile, carolFile }
}

function exporterFor(world, limits) {
  return createTeamExporter({ ...(limits && { limits }), classCopyMark: world.classCopyMark ?? (async () => ({})), db: world.db, cloudUrl: CLOUD, readFile: async (key) => world.files.get(key) ?? null })
}

function importerFor(world, overrides = {}) {
  let n = 0
  let share = 0
  return createTeamImporter({
    db: world.db,
    home: () => APP,
    newId: () => 'N' + String(++n).padStart(16, '0'),
    newShareId: async () => 'f' + String(++share).padStart(9, '0'),
    newAccessKey: async () => 'k' + String(++share).padStart(9, '0'),
    createSlate: (row) => world.db.slates.insertOne({ ...row, revision: 1 }),
    classifyFile: (bytes, ext) => classifyUpload(bytes, 'file.' + ext),
    async storeFile({ body, ext, ownerUserId }) {
      const key = `2026/11/22/u_${ownerUserId}_${'S' + String(++n).padStart(16, '0')}.${ext}`
      world.files.set(key, body)
      return { url: `${CLOUD}/${key}`, key }
    },
    deleteFile: async (key) => world.files.delete(key),
    validateBoard: validateWorkshop,
    teamClaims: CLAIMS,
    aiProviders: ['openai-compatible', 'deepinfra', 'anthropic'],
    ...overrides,
  })
}

async function collect(stream) {
  const parts = []
  for await (const part of stream) parts.push(part)
  return Buffer.concat(parts)
}

async function exportBytes(world, orgId, options = {}) {
  const skipped = []
  const bytes = await collect(
    writeArchive(exporterFor(world).records(orgId, { skipped }), { head: { createdAt: 'now', source: { instance: APP, team: 'x' }, ...(!world.olderFile && { classMarks: exporterFor(world).classMarks }) }, ...options })
  )
  return { bytes, skipped }
}

async function* from(bytes, size = 4096) {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size)
}

async function lines(bytes, options) {
  const out = []
  const reader = readArchive(from(bytes), options)
  for (;;) {
    const next = await reader.next()
    if (next.done) return { records: out, verified: next.value }
    out.push(next.value)
  }
}

const signer = () => {
  const pair = generateKeyPairSync('ed25519')
  return { privateKey: pair.privateKey, publicKey: pair.publicKey }
}

test('an archive reads back line for line, plain or encrypted, and is signed', async () => {
  const world = seed()
  const key = signer()
  const plain = await exportBytes(world, world.A, { signer: key })
  const sealed = await exportBytes(world, world.A, { signer: key, passphrase: 'correct horse battery staple', logN: 14 })
  assert.equal(sealed.bytes.subarray(0, 7).toString('latin1'), 'SBXTEAM')
  const a = await lines(plain.bytes)
  const b = await lines(sealed.bytes, { passphrase: 'correct horse battery staple' })
  assert.equal(a.records[0].t, 'head')
  assert.equal(a.records[0].format, 'slatebox-team-export')
  assert.equal(a.records[0].version, 2)
  assert.deepEqual(a.records.slice(1), b.records.slice(1))
  assert.ok(a.verified.signer.fingerprint)
  assert.equal(a.verified.signer.fingerprint, b.verified.signer.fingerprint)
  // The encrypted archive says nothing readable about the team.
  for (const word of ['Roadmap', 'Acme', 'alice@acme.test']) assert.equal(sealed.bytes.includes(word), false)
})

test('a copy of a class slate, and an item made from one, stay so on the server a team moves to; the others arrive as they were', async () => {
  const world = seed()
  world.classCopyMark = async ({ slateId, shareId }) => (slateId === 'slateA1' || shareId === 'aaaa000001' ? { classCopy: true } : slateId === 'slateA2' ? { classCopy: 'unsure' } : {})
  const item = (_id, more) => ({ _id, kind: 'slate', origin: 'user', authorId: world.alice, title: _id, summary: 'x', status: 'draft', draft: { kind: 'slate', slate: { options: { name: _id }, nodes: [] } }, ...more })
  for (const row of [item('kept', { fromClassSlate: true }), item('older', { sourceShareId: 'aaaa000001' }), item('plain', { sourceShareId: 'aaaa000002' }), item('alone'), item('said', { fromClassSlate: false })]) world.db.libraryItems.rows.set(row._id, row)
  const { bytes } = await exportBytes(world, world.A, { signer: signer() })
  const { records } = await lines(bytes)
  assert.doesNotMatch(JSON.stringify(records), /classCopy|fromClassSlate/)
  const { importId, report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const slates = [...world.db.slates.rows.values()].filter((row) => row.teamImportId === importId), items = [...world.db.libraryItems.rows.values()].filter((row) => row.teamImportId === importId)
  assert.deepEqual(Object.fromEntries(slates.map((row) => [row.options.name, row.classCopy])), { Roadmap: true, Notes: 'unsure' })
  assert.deepEqual(Object.fromEntries(items.map((row) => [row.title, row.fromClassSlate])), { kept: true, older: true, plain: false, alone: 'unsure', said: false })
  assert.equal(slates.some((row) => 'pictureSearch' in row), false)
  assert.equal(JSON.stringify(report.leftOut ?? []).includes('pictureSearch'), false)

  // a file from a server that didn't ask yet: what says nothing is unknown, what says "class" stays one
  const older = seed()
  Object.assign(older, { olderFile: true, classCopyMark: async ({ slateId, shareId }) => (slateId === 'slateA1' || shareId === 'aaaa000001' ? { classCopy: true } : {}) })
  for (const row of [item('kept', { fromClassSlate: true }), item('said', { fromClassSlate: false })]) older.db.libraryItems.rows.set(row._id, row)
  const { importId: olderId } = await importerFor(older).importArchive(readArchive(from((await exportBytes(older, older.A)).bytes)), { actorUserId: older.root })
  const landed = (rows) => [...rows.values()].filter((row) => row.teamImportId === olderId)
  assert.deepEqual(Object.fromEntries(landed(older.db.slates.rows).map((row) => [row.options.name, row.classCopy])), { Roadmap: true, Notes: 'unsure' })
  assert.deepEqual(Object.fromEntries(landed(older.db.libraryItems.rows).map((row) => [row.title, row.fromClassSlate])), { kept: true, said: 'unsure' })

  // a word this server doesn't know, from a newer one, is no promise either
  for (const word of ['unknown', 'on', 'later', null, '']) {
    const newer = seed()
    newer.db.libraryItems.rows.set('said', item('said', { fromClassSlate: false }))
    for (const slate of newer.db.slates.rows.values()) slate.nodes = []
    const said = []
    for await (const record of exporterFor(newer).records(newer.A)) said.push(structuredClone(record))
    for (const record of said) if (record.t === 'doc' && ['slates', 'library'].includes(record.s)) {
      record.d.pictureSearch = word
      if (record.s === 'slates') record.h = contentHash(record.d) // (that server's own checksum)
    }
    const { importId: id } = await importerFor(newer).importArchive(readArchive(from(await craft(said, { head: { createdAt: 'now', source: { instance: APP }, classMarks: true } }))), { actorUserId: newer.root })
    const came = (name, mark) => [...newer.db[name].rows.values()].filter((row) => row.teamImportId === id).map((row) => row[mark])
    assert.deepEqual([came('slates', 'classCopy'), came('libraryItems', 'fromClassSlate')], [['unsure', 'unsure'], ['unsure']], String(word))
  }
})

test('a wrong passphrase, a changed byte, a cut-off end and a changed line are each refused', async () => {
  const world = seed()
  const sealed = (await exportBytes(world, world.A, { passphrase: 'correct horse battery staple', logN: 14 })).bytes
  await assert.rejects(lines(sealed), { code: 'passphrase_required' })
  await assert.rejects(lines(sealed, { passphrase: 'wrong horse battery staple' }), { code: 'passphrase_wrong' })
  const flipped = Buffer.from(sealed)
  flipped[flipped.length - 40] ^= 1
  await assert.rejects(lines(flipped, { passphrase: 'correct horse battery staple' }), { code: 'corrupt' })
  await assert.rejects(lines(sealed.subarray(0, sealed.length - 30), { passphrase: 'correct horse battery staple' }), (error) => ['truncated', 'corrupt'].includes(error.code))

  const plain = (await exportBytes(world, world.A, { signer: signer() })).bytes
  const text = gunzipSync(plain).toString('utf8')
  // A line changed and gzipped again: the digest no longer matches.
  await assert.rejects(lines(gzipSync(Buffer.from(text.replace('Roadmap', 'Roadmop')))), { code: 'digest_mismatch' })
  // Its end line dropped: the archive ends early.
  await assert.rejects(lines(gzipSync(Buffer.from(text.split('\n').slice(0, -2).join('\n') + '\n'))), { code: 'truncated' })
  // A digest recomputed by someone without the key: the signature no longer matches.
  const all = text.trim().split('\n')
  const end = JSON.parse(all.at(-1))
  const body = all.slice(0, -1).map((line) => line.replace('Roadmap', 'Roadmop'))
  const { createHash } = await import('node:crypto')
  const digest = createHash('sha256')
  for (const line of body) digest.update(line + '\n')
  end.digest = digest.digest('hex')
  await assert.rejects(lines(gzipSync(Buffer.from([...body, JSON.stringify(end)].join('\n') + '\n'))), { code: 'signature_invalid' })
  // Not an archive at all.
  await assert.rejects(lines(Buffer.from('hello world, this is not an archive at all')), { code: 'format_unknown' })
})

test('the reader keeps to its limits: a gzip that expands too far and an over-long line are refused', async () => {
  const bomb = gzipSync(Buffer.alloc(5 * 1024 * 1024, 0x61))
  await assert.rejects(lines(bomb, { limits: { ...LIMITS, totalBytes: 1024 * 1024 } }), { code: 'too_large' })
  const head = JSON.stringify({ t: 'head', format: 'slatebox-team-export', version: 2 })
  await assert.rejects(lines(gzipSync(Buffer.from(head + '\n' + 'x'.repeat(300000))), { limits: { ...LIMITS, lineBytes: 100000 } }), { code: 'too_large' })
  await assert.rejects(lines(gzipSync(Buffer.from(JSON.stringify({ t: 'head', format: 'slatebox-team-export', version: VERSION + 1 }) + '\n'))), { code: 'version_unknown' })
  // A newer archive than this server reads: update this server. Older than it reads: export again.
  await assert.rejects(lines(gzipSync(Buffer.from(JSON.stringify({ t: 'head', format: 'slatebox-team-export', version: VERSION + 1 }) + '\n'))), { message: /Update this server to the latest Slatebox, then import it again/ })
  await assert.rejects(lines(gzipSync(Buffer.from(JSON.stringify({ t: 'head', format: 'slatebox-team-export', version: 1 }) + '\n'))), { code: 'version_too_old', message: /Export it again from an up-to-date server/ })
})

test('a team that turned picture and icon search off has it off where it is imported', async () => {
  for (const pictureSearch of ['off', undefined, 'on']) {
    const world = seed()
    await world.db.organizations.updateOne({ _id: world.A }, { $set: { pictureSearch } })
    const { bytes } = await exportBytes(world, world.A)
    const imported = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
    const { teamId } = await importerFor(world).confirm(imported.importId, {})
    assert.equal(world.db.organizations.docs().find((one) => one._id === teamId).pictureSearch, pictureSearch === 'off' ? 'off' : undefined)
  }
})

test('an export holds everything the team owns and no secret', async () => {
  const world = seed()
  const { bytes, skipped } = await exportBytes(world, world.A)
  const text = gunzipSync(bytes).toString('utf8')
  for (const secret of SECRETS) assert.equal(text.includes(secret), false, `the export holds ${secret}`)
  for (const field of ['"services"', '"tokenHash"', '"cipher"', '"accessKey"', '"bcrypt"', '"hashedToken"', '"loginTokens"', '"prefix"', '"stripeCustomerId"'])
    assert.equal(text.includes(field), false, `the export has a ${field} field`)
  const { records } = await lines(bytes)
  const of = (section) => records.filter((record) => record.t === 'doc' && record.s === section).map((record) => record.d)
  assert.deepEqual(of('team'), [{ _id: world.A, name: 'Acme', createdOn: 1, students: false }])
  assert.deepEqual(of('members').map((m) => [m.email, m.owner, m.roles]), [['alice@acme.test', true, ['admin']], ['bob@acme.test', false, ['canViewUsers']]])
  assert.deepEqual(of('slates').map((s) => s.options.name), ['Roadmap', 'Notes'])
  assert.deepEqual(of('versions').map((v) => v.kept ?? null), [null], 'those people made')
  assert.equal(of('events').length, 1)
  assert.deepEqual(of('comments').map((c) => c.text), ['Looks good'])
  assert.equal(of('presentations').length, 1)
  assert.equal(of('presentationChats').length, 1)
  assert.deepEqual(of('links').map((l) => [l.slateId, l.type, l.userId, l.role]), [['slateA1', 'public', null, 'READ'], ['slateA2', 'private', world.alice, 'EDIT']])
  assert.equal(of('settings')[0].primary, '#123456')
  assert.deepEqual(of('ai')[0].connections, [
    { name: 'ours', provider: 'openai-compatible', baseUrl: 'https://llm.example.com/v1', model: 'm1', hadKey: true },
    { name: 'office', provider: 'openai-compatible', baseUrl: 'https://10.0.0.5/v1', hadKey: true },
  ])
  assert.deepEqual(of('tokens').map((t) => [t.name, t.scopes, t.revoked]), [['CI bot', ['slates:read'], false], ['old', ['slates:read'], true]])
  const fileRecords = records.filter((record) => record.t === 'file')
  assert.equal(fileRecords.length, 1)
  assert.equal(fileRecords[0].d.size, PNG.length)
  // The board and its rules travel as they are; the slate carries its content hash.
  const roadmap = records.find((record) => record.s === 'slates' && record.d.options.name === 'Roadmap')
  assert.equal(roadmap.d.creative.model.behaviour.rules[0].on, true)
  assert.match(roadmap.h, /^[0-9a-f]{64}$/)
  assert.deepEqual(skipped, [{ s: 'files', id: `${CLOUD}/${world.carolFile}`, reason: 'another_team' }])
  // The sections come in the order the format lists.
  const order = records.filter((record) => record.t === 'doc').map((record) => record.s)
  assert.deepEqual([...new Set(order)], ['team', 'members', 'index', 'slates', 'versions', 'events', 'comments', 'presentations', 'presentationChats', 'links', 'settings', 'ai', 'tokens'])
})

test('the names of saves that changed nothing are in no export, so an older install finds the slate as its check says; a file from a server of the release before, which wrote them, is read too', async () => {
  const world = seed(), names = [{ saves: ['one'], savesBy: 'x' }]
  const roadmap = async () => (await lines((await exportBytes(world, world.A)).bytes)).records.find((record) => record.s === 'slates' && record.d._id === 'slateA1')
  const before = await roadmap()
  await world.db.slates.updateOne({ _id: 'slateA1' }, { $set: { emptySaves: names } })
  const after = await roadmap()
  assert.deepEqual([after.h, 'emptySaves' in after.d], [before.h, false])
  // (the release before: in the slate, and in the check)
  const doc = { ...before.d, emptySaves: names }
  assert.equal(matchesContentHash(doc, (url) => url, contentHash(doc)), true)
  assert.notEqual(contentHash(doc), contentHash(before.d))
})

// A slate's hash as a server from before 2.71 counts it, copied from its format.mjs (projectId left out of the list too, as
// before 2.2). Such servers run at people's own places and leave out each slate whose hash they don't find again, so this
// copy never changes with the code.
function hashOfAnOlderServer(slate, fileName) {
  const top = ['_id', 'shareId', 'userId', 'orgId', 'created', 'lastSaved', 'revision', 'recentTouches', 'teamImportId', 'importedVisibility', 'importedFrom',
    'isTemplate', 'isFeatured', 'featured', 'featuredOn', 'templateApproved', 'isCommunity', 'library', 'libraryOrigin']
  const settings = ['id', 'shareId', 'isPrivate', 'isPublic', 'isUnlisted', 'searchName', 'searchText', 'searchDescription', 'isTemplate', 'templateApproved', 'isFeatured', 'isCommunity']
  const without = (value, names) => Object.fromEntries(Object.entries(value).filter(([name]) => !names.includes(name)))
  const rest = Object.fromEntries(Object.entries(without(slate, top)).filter(([name]) => !/^search[A-Z]/.test(name)))
  if (rest.options) rest.options = without(rest.options, settings)
  const address = (url) => fileName(url).replace(/\/canvas\/[A-Za-z0-9_-]{1,80}(?=$|[/?#])/, '/canvas/*')
  const sorted = (value) => {
    if (typeof value === 'string') return value.replace(/https?:\/\/[^\s"'<>()\\]+/g, address)
    if (Array.isArray(value)) return value.map(sorted)
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((name) => [name, sorted(value[name])]))
    return value
  }
  return createHash('sha256').update(JSON.stringify(sorted(rest))).digest('hex')
}

test('a server from before a name was made takes every slate: the file holds none of this server\'s own names, and the hash is the one that server counts', async () => {
  const world = seed()
  const full = world.db.slates.rows.get('slateA1')
  // every name a list here leaves out of the hash, so one added to a list later is in it as well
  for (const name of [...IDENTITY_FIELDS, ...SLATE_FLAGS]) full[name] ??= name === 'solidGone' ? [{ id: 'n9', solidKind: 'cut', solidDepth: 6 }] : 5
  for (const name of [...OPTION_IDENTITY, ...OPTION_FLAGS]) full.options[name] ??= 'x'
  full.emptySaves = [{ saves: ['one'], savesBy: 'x' }]
  const { bytes } = await exportBytes(world, world.A)
  const { records } = await lines(bytes)
  const files = new Map(records.filter((record) => record.t === 'file').map((record) => [record.d.url, 'sbx-file:' + record.d.sha256]))
  const slates = records.filter((record) => record.s === 'slates')
  assert.equal(slates.length, 2)
  for (const { d, h } of slates) {
    assert.deepEqual(NOT_IN_A_FILE.filter((name) => name in d), [], d.options.name)
    assert.equal(hashOfAnOlderServer(d, (url) => files.get(url) ?? url), h, `${d.options.name}: an older server would leave it out. This server's own names go into NOT_IN_A_FILE (format.mjs)`)
  }
  assert.deepEqual([slates[0].d.nodes, slates[0].d.creative], [full.nodes, full.creative], 'what the slate holds is all there')
})

test('a file from a server put back to a version from before 2.71, comes in whole; one changed word and the slate is refused', async () => {
  const world = seed()
  Object.assign(world.db.slates.rows.get('slateA1'), { projectId: 'theirs', roomTime: 1766000000000, solidGone: [{ id: 'n9', solidKind: 'cut' }] })
  const exporter = createTeamExporter({ db: world.db, cloudUrl: CLOUD, readFile: async () => null })
  const file = async (change = (d) => d) => {
    async function* records() {
      for await (const record of exporter.records(world.A)) {
        if (record.s !== 'slates') { yield record; continue }
        const d = { ...record.d, ...(record.d._id === 'slateA1' && { roomTime: 1766000000000, solidGone: [{ id: 'n9', solidKind: 'cut' }] }) }
        yield { ...record, d: change(structuredClone(d)), h: hashOfAnOlderServer(d, (url) => url) }
      }
    }
    return collect(writeArchive(records(), { head: { createdAt: 'now', source: { instance: APP, team: 'x' } } }))
  }
  const whole = seed()
  const { report } = await importerFor(whole).importArchive(readArchive(from(await file())), { actorUserId: whole.root })
  assert.deepEqual([report.sections.slates, report.skipped.filter((row) => row.section === 'slates')], [{ created: 2, skipped: 0 }, []])
  const landed = [...whole.db.slates.rows.values()].filter((row) => row.teamImportId)
  assert.deepEqual(landed.filter((row) => NOT_IN_A_FILE.some((name) => name in row)), [], 'and none of that server\'s own names is stored here')
  const touched = seed()
  const other = await importerFor(touched).importArchive(readArchive(from(await file((d) => { if (d._id === 'slateA1') d.nodes[0].options.text = d.nodes[0].options.text.replace('Ship', 'Skip'); return d }))), { actorUserId: touched.root })
  assert.deepEqual([other.report.sections.slates, other.report.skipped.filter((row) => row.section === 'slates')], [{ created: 1, skipped: 1 }, [{ section: 'slates', id: 'slateA1', name: 'Roadmap', reason: 'hash_mismatch' }]])
})

test('a slate and a library item with any board of the catalog come in, one with a poll, a quiz or a ranking on it too; a check that doesn\'t fit its board does not', async () => {
  const world = seed()
  const boards = new Map(catalog.map((entry) => [entry.id, builtinContent(entry).workshop]))
  const ids = [...boards.keys()]
  const checks = ids.filter((id) => boards.get(id).quiz)
  assert.ok(checks.length >= 5, `boards with a check: ${checks.join(', ')}`)
  const put = (id, model) => {
    world.db.slates.rows.set('s-' + id, { _id: 's-' + id, shareId: 'share-' + id, userId: world.alice, orgId: world.A, options: { id: 's-' + id, name: id }, nodes: [], creative: { model, revision: 1 } })
    world.db.libraryItems.rows.set('i-' + id, { _id: 'i-' + id, kind: 'component', origin: 'user', authorId: world.alice, title: id, summary: 'x', status: 'draft', draft: { kind: 'component', workshop: model } })
  }
  for (const [id, board] of boards) put(id, board)
  const wrong = structuredClone(boards.get(checks[0]))
  wrong.quiz.questions[0].cards = ['not-on-the-board']
  put('wrong', wrong)
  // what looks like a question, with no board that asks it, is a board like any other
  put('alone', boards.get(ids[0]))
  world.db.slates.rows.get('s-alone').creative.quiz = { questions: [{ qid: 'q1', version: 1, title: 'x', lanes: [{ id: 'a', label: 'A' }], cards: [{ id: 'c', label: 'C', laneId: 'nowhere' }] }] }
  const { bytes } = await exportBytes(world, world.A)
  const { report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.skipped.filter((row) => ['slates', 'library'].includes(row.section)), [{ section: 'slates', id: 's-wrong', name: 'wrong', reason: 'invalid_board' }, { section: 'slates', id: 's-alone', name: 'alone', reason: 'invalid_board' }, { section: 'library', id: 'i-wrong', name: 'wrong', reason: 'invalid_board' }])
  assert.deepEqual([report.sections.slates.created, report.sections.library.created], [ids.length + 2, ids.length + 1])
  const landed = [...world.db.slates.rows.values()].find((row) => row.teamImportId && row.options.name === checks[0])
  assert.deepEqual(landed.creative.model.quiz, boards.get(checks[0]).quiz, 'the check is there as it was')
  // its rules are off, and it can still be opened: a ranking keeps the limit its column needs
  for (const row of world.db.slates.rows.values()) if (row.teamImportId && row.creative) validateWorkshop(structuredClone(row.creative.model))
})

test('what belongs to a slate that was left out is left out with it, and counted', async () => {
  const world = seed()
  const records = []
  for await (const record of exporterFor(world).records(world.A)) records.push(structuredClone(record))
  records.find((record) => record.t === 'doc' && record.s === 'slates' && record.d._id === 'slateA1').d.options.description = 'changed on the way'
  const before = Object.fromEntries(['snapshots', 'comments', 'presentations', 'presentationChats', 'slateAccess'].map((name) => [name, world.db[name].docs().length]))
  const { report } = await importerFor(world).importArchive(readArchive(from(await craft(records))), { actorUserId: world.root })
  assert.deepEqual(report.sections.slates, { created: 1, skipped: 1 })
  for (const section of ['versions', 'comments', 'presentations', 'presentationChats']) assert.deepEqual(report.sections[section], { created: 0, skipped: 1 }, section)
  assert.deepEqual(report.skipped.filter((row) => row.reason === 'slate_missing').map((row) => row.section).sort(), ['comments', 'links', 'presentationChats', 'presentations', 'versions'])
  // (the other slate's own sharing came)
  for (const [name, count] of Object.entries(before)) assert.equal(world.db[name].docs().length, count + (name === 'slateAccess' ? 1 : 0), name)
})

test('rows of a slate that is nowhere go with their team, and a person\'s comments with their account; the rest stays', async () => {
  const { createSlatelessRows } = await import('../web/app/server/team-export/slateless-rows.mjs')
  const DAY = 86400000
  const setUp = async ({ skipped = 1, created = Date.now() - DAY, came = ['share-here', 'share-forgotten'], named = came } = {}) => {
    const db = { ...memoryDb(), slateTrash: memoryDb().slates, deletedSlates: memoryDb().slates }
    const add = (name, rows) => Promise.all(rows.map((row) => db[name].insertOne(row)))
    await add('imports', [['I1', 'org'], ['I2', 'other']].map(([_id, orgId]) => ({ _id, orgId, state: 'confirmed', createdAt: new Date(created), report: { sections: { slates: { created: came.length, skipped } }, slates: named.map((shareId) => ({ shareId })) } })))
    await add('slates', [{ _id: 'here', shareId: 'share-here' }])
    await add('slateTrash', [{ _id: 'binned', shareId: 'share-binned' }])
    await add('deletedSlates', [{ _id: 'deleted', shareId: 'share-deleted' }])
    for (const name of ['snapshots', 'comments', 'slateAccess'])
      await add(name, ['here', 'binned', 'never'].flatMap((slateId) => ['ann', 'ben'].map((who) => ({ _id: `${slateId}-${who}`, slateId, teamImportId: 'I1', createdByUserId: who }))))
    await add('comments', [{ _id: 'elsewhere', slateId: 'never2', teamImportId: 'I2', createdByUserId: 'ben' }, { _id: 'no slate said', teamImportId: 'I1', createdByUserId: 'ann' }])
    await add('slateAccess', [{ _id: 'team here', slateId: 'here', orgId: 'org' }, { _id: 'team never', slateId: 'never', orgId: 'org' }, { _id: 'other never', slateId: 'never', orgId: 'other' }])
    for (const name of ['presentations', 'presentationChats'])
      await add(name, [...['here', 'binned', 'deleted', 'forgotten', 'never'].map((one) => ({ _id: one, slateShareId: 'share-' + one, orgId: 'org', teamImportId: 'I1' })), { _id: 'own', slateShareId: 'share-nowhere', orgId: 'org' },
        ...[{ copiedOn: 1 }, { originalPresentationId: 'here' }].map((copied, n) => ({ _id: 'copy' + n, slateShareId: 'share-nowhere', orgId: 'org', teamImportId: 'I1', ...copied }))])
    return { db, left: (name) => db[name].docs().map((row) => row._id).sort(), rows: createSlatelessRows({ db }) }
  }
  const STAY = ['binned-ann', 'binned-ben', 'here-ann', 'here-ben']

  const team = await setUp()
  assert.equal(await team.rows.teamGone('org'), 9)
  assert.deepEqual(team.left('snapshots'), STAY)
  assert.deepEqual(team.left('comments'), [...STAY, 'elsewhere', 'no slate said'].sort(), "another team's stay, and one that names no slate")
  assert.deepEqual(team.left('slateAccess'), [...STAY, 'other never', 'team here'].sort())
  // only an import's go here: a presentation of a deleted slate (also of one deleted before that was remembered: the
  // report names it), one no import brought, and a copy, stay
  for (const name of ['presentations', 'presentationChats']) assert.deepEqual(team.left(name), ['binned', 'copy0', 'copy1', 'deleted', 'forgotten', 'here', 'own'], name)
  assert.equal(await team.rows.teamGone('org'), 0, 'told again: nothing more')

  const person = await setUp()
  assert.equal(await person.rows.accountGone('ann'), 1)
  assert.deepEqual(person.left('comments'), [...STAY, 'elsewhere', 'never-ben', 'no slate said'].sort(), 'only theirs, only there')
  assert.equal(person.left('snapshots').length, 6)

  // an import that left no slate out, one so old that a deleted slate is forgotten, or one whose report doesn't name all that
  // came: its presentations stay
  for (const how of [{ skipped: 0 }, { created: Date.now() - 400 * DAY }, { named: ['share-here'] }]) {
    const w = await setUp(how)
    assert.equal(await w.rows.teamGone('org'), 7)
    assert.equal(w.left('presentations').length, 8)
  }
  // both ends hear of it: a team deleted, and an account that ends on any path (removal-hooks.mjs)
  const { readFileSync } = await import('node:fs')
  const wired = readFileSync(new URL('../web/app/server/team-export/meteor.js', import.meta.url), 'utf8')
  assert.match(wired, /addRemovalHooks\(\{ teamRemoved: slatelessRows\.teamGone, accountRemoved: \(userId\) => slatelessRows\.accountGone\(userId\) \}\)/)
})

test('links between the slates of a team open here after an import; one to a slate that was left out opens the copy it came from', async () => {
  const HERE = 'https://here.example.test'
  const linked = async ({ without = null, source = APP } = {}) => {
    const world = seed()
    const nodes = [
      `${APP}/canvas/aaaa000002`, `${APP}/canvas/aaaa000002?note=n1`, 'https://else.example.test/canvas/aaaa000002', `${APP}/canvas/bbbbbbbbbb`,
    ].map((data, i) => ({ options: { id: 'l' + i, text: 'See notes', link: { show: true, type: 'url', data } } }))
    nodes.push({ options: { id: 'in', text: `Read ${APP}/canvas/aaaa000002 first`, link: { show: true, type: 'externalSlate', data: 'aaaa000002' } } })
    const roadmap = world.db.slates.rows.get('slateA1')
    Object.assign(roadmap, { nodes, options: { ...roadmap.options, up: { shareId: 'aaaa000002' } } })
    world.db.snapshots.rows.set('vLinks', { _id: 'vLinks', slateId: 'slateA1', userId: roadmap.userId, created: new Date(5), snapshot: JSON.stringify({ options: { id: 'slateA1' }, nodes }) })
    const records = []
    for await (const record of exporterFor(world).records(world.A)) records.push(structuredClone(record))
    if (without) records.find((record) => record.t === 'doc' && record.s === 'slates' && record.d._id === without).d.options.description = 'changed on the way'
    const { report, importId } = await importerFor(world, { home: () => HERE }).importArchive(readArchive(from(await craft(records, { head: { createdAt: 'now', source: { instance: source } } }))), { actorUserId: world.root })
    const [row, notes] = ['Roadmap', 'Notes'].map((name) => world.db.slates.docs().find((slate) => slate.teamImportId === importId && slate.options.name === name))
    const version = world.db.snapshots.docs().map((one) => one.teamImportId === importId && JSON.parse(one.snapshot)).find((one) => one?.nodes?.length === nodes.length)
    return { report, row, notes, was: nodes, version }
  }
  const linksOf = (slate) => slate.nodes.map(({ options }) => options.link.data)

  const whole = await linked()
  const there = `${HERE}/canvas/${whole.notes.shareId}`
  const arrived = [there, `${there}?note=n1`, 'https://else.example.test/canvas/aaaa000002', `${APP}/canvas/bbbbbbbbbb`, whole.notes.shareId]
  assert.deepEqual(linksOf(whole.row), arrived, 'another site and a slate of nobody here keep their address')
  assert.deepEqual(linksOf(whole.version), arrived)
  assert.equal(whole.row.nodes.at(-1).options.text, `Read ${there} first`)
  assert.equal(whole.row.options.up.shareId, whole.notes.shareId)

  // a file that names another server as its source: its links stay
  assert.deepEqual(linksOf((await linked({ source: 'https://else2.example.test' })).row).slice(0, 2), linksOf({ nodes: whole.was.slice(0, 2) }))

  const part = await linked({ without: 'slateA2' })
  assert.equal(part.notes, undefined)
  const kept = [...linksOf({ nodes: part.was.slice(0, 4) }), `${APP}/canvas/aaaa000002`]
  assert.deepEqual(linksOf(part.row), kept, 'as they were: never an address with nothing at it')
  assert.deepEqual(linksOf(part.version), kept)
  assert.deepEqual([part.row.nodes.at(-1).options.link.type, part.row.nodes.at(-1).options.text], ['url', `Read ${APP}/canvas/aaaa000002 first`])
  assert.equal(part.row.options.up, undefined, 'no slate above it here')
  assert.ok(part.row.importedVisibility && part.row.created && part.row.shareId, 'nothing else of it changed')
  assert.equal(part.report.links.rewritten, whole.report.links.rewritten - 6)
})

test('every place a link can stand, and every way its address is written', async () => {
  const HERE = 'https://here.example.test'
  const T = 'aaaa000002'
  const bring = async ({ without = [], source = APP, embeds = true } = {}) => {
    const world = seed()
    const to = `${APP}/canvas/${T}`
    const words = [
      to, `HTTPS://${new URL(APP).host.toUpperCase()}/canvas/${T}`, `${APP}:443/canvas/${T}/n1`, `see ${to}. Then (${to}), ${to}!`, `${APP}/present/${T}`, `${APP}/embed/${T}`, `/canvas/${T}#n1`,
      `${to}/-/embed?x=1`, `/ see ${to}`, `/canvas/${T}/n1?and=${to}`,
      // never these
      `https://else.example.test/canvas/${T}`, `${APP}:8443/canvas/${T}`, `${APP}@else.example.test/canvas/${T}`, `${APP}/canvas/${T}9`, `${APP}/canvas/LINKKEYSECRET1`, `${APP}/library/${T}`, `${APP}/canvas/Kp7hWq3x`, 'https://else.example.test/canvas/Mr8jXs4y',
    ]
    const roadmap = world.db.slates.rows.get('slateA1')
    roadmap.nodes = words.map((text, i) => ({ options: { id: 'w' + i, text } }))
    roadmap.creative.model.cards = [{ id: 'card-1', laneId: roadmap.creative.model.lanes[0].id, title: `Read ${to}` }]
    world.db.comments.rows.get('c1').text = `Compare ${to}`
    Object.assign(world.db.presentations.rows.get('pr1'), { description: `From ${to}`, viewpoints: [{ id: 's1', narrative: `Now ${to}`, caption: to }] })
    world.db.presentations.rows.set('pr2', { _id: 'pr2', slateShareId: T, userId: world.alice, orgId: world.A, name: 'Notes', viewpoints: [] })
    world.db.presentationChats.rows.get('pc1').prompt.content = `Use ${to}`
    world.db.orgSettings.rows.get('s1').note = `Ours ${to}`
    world.db.libraryItems.rows.set('lib', { _id: 'lib', kind: 'slate', origin: 'user', authorId: world.alice, title: 'Lib', summary: 'x', status: 'draft', sourceShareId: T, draft: { kind: 'slate', slate: { options: { name: 'lib' }, nodes: [{ options: { id: 'q', text: `Item ${to}` } }] } } })
    world.db.snapshots.rows.set('v3', { _id: 'v3', slateId: 'slateA1', userId: world.alice, created: new Date(5), snapshot: JSON.stringify({ nodes: [{ options: { id: 'a', text: to } }] }) })
    const records = []
    for await (const record of exporterFor(world).records(world.A)) records.push(structuredClone(record))
    for (const id of without) {
      const { d } = records.find((record) => record.t === 'doc' && record.d._id === id)
      if (d.options) d.options.description = 'changed on the way'
      else d.slateShareId = 'nowhere'
    }
    const { report, importId } = await importerFor(world, { home: () => HERE, embeds }).importArchive(readArchive(from(await craft(records, { head: { createdAt: 'now', source: { ...(source && { instance: source }) } } }))), { actorUserId: world.root })
    const mine = (name) => world.db[name].docs().filter((row) => row.teamImportId === importId)
    const slate = mine('slates').find((row) => row.options.name === 'Roadmap')
    const deck = mine('presentations').find((row) => row.name === 'Roadmap talk')
    return {
      report, words, item: mine('libraryItems')[0], texts: slate.nodes.map((node) => node.options.text), id: mine('slates').find((row) => row.options.name === 'Notes')?.shareId,
      rest: [slate.creative.model.cards[0].title, mine('comments')[0].text, deck.description, deck.viewpoints[0].narrative, deck.viewpoints[0].caption, mine('presentationChats')[0].prompt.content, mine('orgSettings')[0].note, mine('libraryItems')[0].draft.slate.nodes[0].options.text, ...mine('snapshots').map((row) => row.snapshot).filter((text) => text.includes('/canvas/'))],
    }
  }
  const whole = await bring()
  const to = `${HERE}/canvas/${whole.id}`
  assert.deepEqual(whole.texts, [
    to, to, `${to}/n1`, `see ${to}. Then (${to}), ${to}!`, `${HERE}/present/${whole.id}`, `${HERE}/embed/${whole.id}`, `/canvas/${whole.id}#n1`, `${to}/-/embed?x=1`, `/ see ${to}`, `/canvas/${whole.id}/n1?and=${to}`, ...whole.words.slice(10),
  ])
  assert.deepEqual(whole.rest, [`Read ${to}`, `Compare ${to}`, `From ${to}`, `Now ${to}`, to, `Use ${to}`, `Ours ${to}`, `Item ${to}`, JSON.stringify({ nodes: [{ options: { id: 'a', text: to } }] })])
  assert.equal(whole.report.warnings, undefined)
  assert.equal(whole.item.sourceShareId, whole.id)
  assert.equal(whole.report.links.withKey, 1, 'a link with a key from the Share window: counted, never changed')
  // /embed/<shareId> is a self-hosted server's picture of the presentation: on Slatebox Cloud the same one, where it plays
  const cloud = await bring({ embeds: false })
  assert.equal(cloud.texts[5], `${HERE}/present/${cloud.id}`)
  assert.equal(cloud.texts[7], `${HERE}/canvas/${cloud.id}/-/embed?x=1`, 'a slate in a frame stays one')

  // the slate was left out: everything as it was (a bare path names the server it stood on)
  const was = `${APP}/canvas/${T}`
  const REST = [`Read ${was}`, `Compare ${was}`, `From ${was}`, `Now ${was}`, was, `Use ${was}`, `Ours ${was}`, `Item ${was}`, JSON.stringify({ nodes: [{ options: { id: 'a', text: was } }] })]
  const out = await bring({ without: ['slateA2'] })
  assert.deepEqual(out.texts, out.words.map((text, i) => (i === 1 ? was : i === 2 ? `${was}/n1` : text.startsWith('/canvas') ? APP + text : text)), 'two spellings of one place come back as the first')
  assert.deepEqual(out.rest, REST)
  assert.equal('sourceShareId' in out.item, false, 'made from a slate that is not here')
  // only its presentation was: the slate opens here, the presentation there
  const deckOut = await bring({ without: ['pr2'] })
  assert.deepEqual(deckOut.texts.slice(4, 6), deckOut.words.slice(4, 6))
  assert.equal(deckOut.texts[0], `${HERE}/canvas/${deckOut.id}`)

  // a file that doesn't say where it is from: nothing is changed, and the report says so once
  const unsaid = await bring({ source: null })
  assert.deepEqual(unsaid.texts, unsaid.words)
  assert.deepEqual(unsaid.rest, REST)
  assert.deepEqual(unsaid.report.warnings, ["The file doesn't say which server it came from, so links between its slates keep their old addresses."])
})

test('a link of a team that came earlier, with the old server\'s name and the new id, opens the slate here for whoever may open it', async () => {
  const { createMovedLinks } = await import('../web/app/server/team-export/moved-links.mjs')
  const slates = { '0123456789': { teamImportId: 'I1' }, aaaaaaaaaa: { teamImportId: 'I2' }, bbbbbbbbbb: {} }
  const hereNow = createMovedLinks({
    slateOf: async (shareId) => slates[shareId] ?? null,
    sourceOf: async (importId) => ({ I1: 'https://old.example.test/', I2: undefined })[importId],
    mayOpen: async (userId, shareId) => userId === 'ann' && shareId === '0123456789',
  })
  const old = 'https://old.example.test/canvas/0123456789'
  assert.equal(await hereNow('ann', `${old}?note=1#n`), '/canvas/0123456789?note=1#n')
  assert.equal(await hereNow('ben', old), null, 'not theirs to open: nothing is said')
  for (const address of ['https://else.example.test/canvas/0123456789', 'http://old.example.test/canvas/0123456789', `${old}/n1`, 'https://old.example.test/canvas/aaaaaaaaaa', 'https://old.example.test/canvas/bbbbbbbbbb', 'https://old.example.test/canvas/cccccccccc', '/canvas/0123456789', null, { $ne: 1 }])
    assert.equal(await hereNow('ann', address), null, String(address))
})

test('however many slates a file leaves out, the server is never held for longer', async () => {
  // Two slates came. Three versions of 1.8 MB, the last with a link to a slate that was named and never sent.
  const longestStop = async (named) => {
    const world = seed()
    const records = []
    for await (const record of exporterFor(world).records(world.A)) records.push(structuredClone(record))
    const { slates } = records.find((record) => record.s === 'index').d
    for (let n = 0; n < named; n += 1) slates.push({ id: `gone${n}`, shareId: `gone-share-${n}` })
    // words that begin like a slate's new id, so looking for each id costs its full time
    const nodes = Array.from({ length: 24000 }, (_, n) => ({ options: { id: 'n' + n, text: 'f000000 f00000 f000000 f00000' } }))
    const link = { options: { id: 'z', text: `${APP}/canvas/gone-share-1` } }
    const at = records.findLastIndex((record) => record.s === 'versions') + 1
    records.splice(at, 0, ...[[], [], [link]].map((more, n) => ({ t: 'doc', s: 'versions', d: { _id: 'long' + n, slateId: 'slateA1', userId: world.alice, created: new Date(5), snapshot: JSON.stringify({ nodes: [...nodes, ...more] }) } })))
    const file = await craft(records, { head: { createdAt: 'now', source: { instance: APP } } })
    const importer = importerFor(world, { home: () => 'https://here.example.test' })
    let longest = 0
    let before = performance.now()
    const watch = () => { const now = performance.now(); longest = Math.max(longest, now - before); before = now; next = setImmediate(watch) }
    let next = setImmediate(watch)
    const { importId, report } = await importer.importArchive(readArchive(from(file)), { actorUserId: world.root }).finally(() => clearImmediate(next))
    assert.equal(report.sections.versions.skipped, 0)
    const last = world.db.snapshots.docs().filter((row) => row.teamImportId === importId).map((row) => row.snapshot).find((text) => text.includes('"z"'))
    assert.ok(last.includes(`${APP}/canvas/gone-share-1"`), 'the link opens the copy it came from')
    return longest
  }
  const [few, many] = [await longestStop(2), await longestStop(19998)]
  assert.ok(many < few * 5 + 500, `the longest stop: ${Math.round(few)} ms with 2 left out, ${Math.round(many)} ms with 19,998`)
})

test('what is left out keeps its name in the report: a changed slate, the presentation of a slate that is not there, and one too large to export', async () => {
  const world = seed()
  world.db.slates.rows.get('slateA2').nodes = [{ options: { id: 'n1', text: 'x'.repeat(5000) } }]
  const shareId = world.db.slates.rows.get('slateA1').shareId
  world.db.presentations.rows.set('pA', { _id: 'pA', slateShareId: shareId, userId: world.alice, name: 'Quarterly review', viewpoints: [] })
  const smaller = createTeamExporter({ db: world.db, cloudUrl: CLOUD, readFile: async (key) => world.files.get(key) ?? null, limits: { ...LIMITS, slateBytes: 4000 } })
  const records = []
  for await (const record of smaller.records(world.A)) records.push(structuredClone(record))
  const large = records.find((record) => record.t === 'skip' && record.s === 'slates')
  assert.deepEqual([large.id, large.reason, large.name], ['slateA2', 'too_large', world.db.slates.rows.get('slateA2').options.name])
  for (const record of records) if (record.t === 'doc' && record.s === 'slates') record.d.options.description = 'changed on the way'
  records.find((record) => record.t === 'doc' && record.s === 'presentations' && record.d._id === 'pA').d.slateShareId = 'nowhere'
  const { report } = await importerFor(world).importArchive(readArchive(from(await craft(records))), { actorUserId: world.root })
  const row = (section, id) => report.skipped.find((one) => one.section === section && one.id === id)
  assert.deepEqual(row('slates', 'slateA1'), { section: 'slates', id: 'slateA1', name: world.db.slates.rows.get('slateA1').options.name, reason: 'hash_mismatch' })
  assert.deepEqual(row('presentations', 'pA'), { section: 'presentations', id: 'pA', name: 'Quarterly review', reason: 'slate_missing' })
  assert.deepEqual(row('slates', 'slateA2'), { section: 'slates', id: 'slateA2', name: large.name, reason: 'left_out_by_export:too_large' })
})

test('isolation: one team\'s export never holds another team\'s slates, comments, files, people or keys', async () => {
  const world = seed()
  for (const [orgId, own, other] of [
    [world.A, ['Roadmap', 'Looks good', 'alice@acme.test'], ['Beta secret plans', 'Beta secret comment', 'carol@beta.test', 'slateB1', 'beta-key', 'beta version']],
    [world.B, ['Beta secret plans', 'Beta secret comment', 'carol@beta.test'], ['Roadmap', 'Looks good', 'alice@acme.test', 'slateA1', 'bob@acme.test', 'CI bot', '#123456']],
  ]) {
    const { bytes } = await exportBytes(world, orgId)
    const text = gunzipSync(bytes).toString('utf8')
    for (const word of own) assert.ok(text.includes(word), `${orgId} export lacks ${word}`)
    for (const word of other) assert.equal(text.includes(word), false, `${orgId} export holds ${word}`)
  }
  // Beta's own file is exported for Beta, and its bytes never appear in Acme's.
  const beta = await lines((await exportBytes(world, world.B)).bytes)
  assert.equal(beta.records.filter((record) => record.t === 'file').length, 1)
  const { createHash } = await import('node:crypto')
  const acme = await lines((await exportBytes(world, world.A)).bytes)
  assert.deepEqual(acme.records.filter((record) => record.t === 'file').map((record) => record.d.sha256), [createHash('sha256').update(PNG).digest('hex')])
  assert.notEqual(createHash('sha256').update(world.files.get(world.carolFile)).digest('hex'), createHash('sha256').update(PNG).digest('hex'))
  // A team that does not exist exports nothing.
  assert.equal(await exporterFor(world).preflight('nope'), null)
})

test('isolation: a member in two teams brings to each team\'s export only what they made for that team', async () => {
  const world = seed()
  const { db, A, B, bob } = world
  // Bob is in Acme (his current team) and Beta
  db.users.rows.get(bob).teams = [{ orgId: A, owner: false }, { orgId: B, owner: false }]
  for (const row of [
    { _id: 'tb-a', userId: bob, orgId: A, name: 'Bob acme bot', scopes: ['slates:read'], createdAt: 1, revokedAt: null },
    { _id: 'tb-b', userId: bob, orgId: B, name: 'Bob beta bot', scopes: ['slates:read'], createdAt: 2, revokedAt: null },
  ]) db.apiTokens.rows.set(row._id, row)
  const board = (text) => ({ nodes: [{ options: { id: 'n', text } }] })
  for (const row of [
    { _id: 'li-a', kind: 'slate', origin: 'user', authorId: bob, title: 'Acme shared plan', status: 'draft', draft: board('acme only'), team: { orgId: A, version: 1 } },
    { _id: 'li-b', kind: 'slate', origin: 'user', authorId: bob, title: 'Beta shared plan', status: 'draft', draft: board('beta only'), team: { orgId: B, version: 1 } },
    { _id: 'li-p', kind: 'slate', origin: 'user', authorId: bob, title: 'Bob private draft', status: 'draft', draft: board('private') },
  ]) db.libraryItems.rows.set(row._id, row)
  const textOf = async (orgId) => gunzipSync((await exportBytes(world, orgId)).bytes).toString('utf8')
  const beta = await textOf(B)
  for (const word of ['bob@acme.test', 'Bob beta bot', 'Beta shared plan']) assert.ok(beta.includes(word), `Beta's export lacks ${word}`)
  for (const word of ['Bob acme bot', 'Acme shared plan', 'Bob private draft', 'Roadmap', 'Notes']) assert.equal(beta.includes(word), false, `Beta's export holds ${word}`)
  const acme = await textOf(A)
  for (const word of ['Bob acme bot', 'Acme shared plan']) assert.ok(acme.includes(word), `Acme's export lacks ${word}`)
  for (const word of ['Bob beta bot', 'Beta shared plan', 'Bob private draft']) assert.equal(acme.includes(word), false, `Acme's export holds ${word}`)
  // someone in one team only: everything of theirs travels with it, as before
  db.users.rows.get(bob).teams = [{ orgId: A, owner: false }]
  const alone = await textOf(A)
  for (const word of ['Bob acme bot', 'Bob beta bot', 'Bob private draft']) assert.ok(alone.includes(word), `a one-team member's ${word} stays in the export`)
})

test('a team move stores a found picture under a new name, and its credit and license go with it', async () => {
  const world = seed()
  const url = `${CLOUD}/${world.aliceFile}`
  const credit = { title: 'Lighthouse', by: 'Ada Painter', date: '1880', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }
  const options = world.db.slates.rows.get('slateA1').nodes[0].options
  options.cite = citeWithPicture(null, url, credit)
  const { bytes } = await exportBytes(world, world.A, { signer: signer() })
  await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const moved = world.db.slates.docs().find((slate) => slate.teamImportId && slate.options.name === 'Roadmap').nodes[0].options
  assert.notEqual(moved.image, url)
  assert.deepEqual(pictureCreditOf(moved), pictureCreditOf(options))
  assert.match(pictureCreditOf(moved).line, /Lighthouse, Ada Painter, 1880\. Art Institute of Chicago\. CC0 1\.0\./)
})

// A slate with a cut-out photo of Alice's: the note names it with the photo it was made from, its credit without
const cutOutWorld = ({ photo } = {}) => {
  const world = seed()
  const cut = `2026/12/21/u_${world.alice}_${id17('k', 1)}.png`
  world.files.set(cut, Buffer.concat([PNG, Buffer.from('cut out')]))
  const from = `${CLOUD}/${photo?.(world) ?? world.aliceFile}`
  const options = world.db.slates.rows.get('slateA1').nodes[0].options
  options.image = withOriginal(`${CLOUD}/${cut}`, from)
  options.cite = citeWithPicture(null, pictureOnly(options.image), { title: 'Lighthouse', by: 'Ada Painter', date: '1880', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' })
  assert.ok(pictureCreditOf(options) && JSON.stringify(options.cite).includes(`${CLOUD}/${cut}"`), 'its credit names the file alone')
  const bytesAt = (url) => world.files.get(url.slice(CLOUD.length + 1))
  const landed = () => world.db.slates.docs().find((slate) => slate.teamImportId && slate.options.name === 'Roadmap')
  // another slate of the seeds shows Carol's picture, another team's: named in every export here
  const carols = { s: 'files', id: `${CLOUD}/${world.carolFile}`, reason: 'another_team' }
  return { world, cut, from, options, bytesAt, landed, carols }
}

test('a cut-out photo moves with the photo it was made from, and both are the new server\'s', async () => {
  const { world, cut, options, bytesAt, landed, carols } = cutOutWorld()
  const [cutBytes, photoBytes] = [world.files.get(cut), world.files.get(world.aliceFile)]
  const { bytes, skipped } = await exportBytes(world, world.A)
  const { records } = await lines(bytes)
  const files = new Map(records.filter((record) => record.t === 'file').map((record) => [record.d.url, 'sbx-file:' + record.d.sha256]))
  for (const { d, h } of records.filter((record) => record.s === 'slates')) assert.equal(hashOfAnOlderServer(d, (url) => files.get(url) ?? url), h, 'an older server takes the slate')
  const { report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const { image, cite } = landed().nodes[0].options
  assert.ok(bytesAt(pictureOnly(image)).equals(cutBytes))
  assert.ok(bytesAt(originalOf(image)).equals(photoBytes), 'Put the original back has the photo here')
  for (const old of [cut, world.aliceFile]) assert.ok(!JSON.stringify(landed()).includes(old.split('/').pop()), 'nothing points at the old server')
  assert.deepEqual(pictureCreditOf({ image, cite }), pictureCreditOf(options), 'its credit stays with it')
  const alice = world.db.users.docs().find((user) => user.teamImportId && user.profile.firstName === 'Alice')._id
  for (const url of [pictureOnly(image), originalOf(image)]) assert.ok(url.includes(`/u_${alice}_`), 'the file is still hers')
  assert.deepEqual([report.files.created, report.sections.files, skipped], [2, { created: 2, skipped: 0 }, [carols]], 'each file is stored and counted once')
})

test('a photo behind a cut-out that did not come is counted, and the cut-out comes', async () => {
  const gone = cutOutWorld({ photo: ({ alice }) => `2026/12/21/u_${alice}_${id17('w', 1)}.png` })
  const theirs = cutOutWorld({ photo: ({ carolFile }) => carolFile })
  const elsewhere = cutOutWorld()
  elsewhere.options.image = withOriginal(pictureOnly(elsewhere.options.image), 'https://museum.example/1.jpg')
  for (const [{ world, cut, landed, options, carols }, left] of [[gone, 'missing'], [theirs, 'another_team'], [elsewhere, null]]) {
    const original = originalOf(options.image)
    const { bytes, skipped } = await exportBytes(world, world.A)
    assert.deepEqual(skipped, left === 'missing' ? [carols, { s: 'files', id: original, reason: left }] : [carols])
    if (left === 'another_team') assert.equal(carols.id, original, 'one file, named once')
    const { report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
    assert.deepEqual(report.skipped, left === 'missing' ? [{ section: 'files', id: original, reason: 'left_out_by_export:missing' }] : [])
    const { image } = landed().nodes[0].options
    assert.ok(pictureOnly(image) !== `${CLOUD}/${cut}` && world.files.has(pictureOnly(image).slice(CLOUD.length + 1)))
    assert.equal(originalOf(image), original, 'the photo stays where it is')
  }
  // the cut-out is gone and its photo is there: the photo comes
  const lost = cutOutWorld()
  lost.world.files.delete(lost.cut)
  const { bytes, skipped } = await exportBytes(lost.world, lost.world.A)
  assert.deepEqual(skipped, [lost.carols, { s: 'files', id: `${CLOUD}/${lost.cut}`, reason: 'missing' }], 'left out once, whatever its addresses')
  await importerFor(lost.world).importArchive(readArchive(from(bytes)), { actorUserId: lost.world.root })
  const { image } = lost.landed().nodes[0].options
  assert.ok(pictureOnly(image) === `${CLOUD}/${lost.cut}` && lost.bytesAt(originalOf(image)).equals(PNG) && !image.includes(lost.world.aliceFile.split('/').pop()))
})

test('a file from an older server names a cut-out by one of its two addresses: both are changed here', async () => {
  for (const named of [true, false]) {
    const { world, cut, options, bytesAt, landed } = cutOutWorld()
    const cutBytes = world.files.get(cut)
    async function* records() {
      const files = new Map()
      let leave = null
      for await (const record of exporterFor(world).records(world.A)) {
        if (record.t === 'file') {
          leave = record.d.url.startsWith(`${CLOUD}/${cut}`) && record.d.url.includes('#') !== named
          if (!leave) files.set(record.d.url, 'sbx-file:' + record.d.sha256)
        }
        if (leave && (record.t === 'file' || record.t === 'chunk')) continue
        yield record.s === 'slates' && record.t === 'doc' ? { ...record, h: contentHash(record.d, (url) => files.get(url) ?? url) } : record
      }
    }
    const bytes = await collect(writeArchive(records(), { head: { createdAt: 'now', source: { instance: APP, team: 'x' } } }))
    const { report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
    assert.deepEqual(report.skipped, [])
    const { image, cite } = landed().nodes[0].options
    assert.ok(bytesAt(pictureOnly(image)).equals(cutBytes) && bytesAt(originalOf(image)).equals(PNG))
    assert.ok(!JSON.stringify(landed()).includes(cut.split('/').pop()))
    assert.deepEqual(pictureCreditOf({ image, cite }), pictureCreditOf(options))
  }
})

test('a cut-out photo and a link between two slates, in one note and one text: each points at what is here', async () => {
  const { world, cut, options, bytesAt, landed } = cutOutWorld()
  const link = `${APP}/canvas/aaaa000002`
  options.text = `See ${link} and ${options.image}`
  options.link = '/canvas/aaaa000002'
  const { bytes } = await exportBytes(world, world.A)
  const { report } = await importerFor(world, { home: () => 'https://here.example.test' }).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.skipped, [])
  const notes = world.db.slates.docs().find((slate) => slate.teamImportId && slate.options.name === 'Notes')
  const moved = landed().nodes[0].options
  assert.equal(moved.text, `See https://here.example.test/canvas/${notes.shareId} and ${moved.image}`)
  assert.equal(moved.link, `/canvas/${notes.shareId}`)
  assert.ok(bytesAt(pictureOnly(moved.image)) && bytesAt(originalOf(moved.image)).equals(PNG))
  for (const old of [cut.split('/').pop(), world.aliceFile.split('/').pop(), 'aaaa000002']) assert.ok(!JSON.stringify(landed().nodes).includes(old), old)
})

test('one file named by many addresses is in the archive four times at most', async () => {
  const world = seed()
  const url = `${CLOUD}/${world.aliceFile}`
  world.db.slates.rows.get('slateA1').nodes.push(...Array.from({ length: 50 }, (_, n) => ({ options: { id: 'm' + n, image: `${url}?size=${n}` } })))
  const { records } = await lines((await exportBytes(world, world.A)).bytes)
  assert.equal(records.filter((record) => record.t === 'file').length, 4)
  const { report } = await importerFor(world).importArchive(readArchive(from((await exportBytes(world, world.A)).bytes)), { actorUserId: world.root })
  assert.deepEqual([report.sections.slates.skipped, report.skipped, report.files.created], [0, [], 1])
  const moved = world.db.slates.docs().find((slate) => slate.teamImportId && slate.options.name === 'Roadmap')
  assert.ok(moved.nodes.length > 50 && !JSON.stringify(moved).includes(world.aliceFile.split('/').pop()), 'every one of them shows the picture here')
})

test('a link anyone can open stays on its server: the archive says how many, never their ids, and the import makes none', async () => {
  const world = seed()
  const plain = await exportBytes(world, world.A)
  world.db.sharedLinks = teamCollection('sharedLinks')
  for (const row of [
    { _id: 'SECRETLINKID1', slateId: 'slateA1', on: true, forms: ['view'] },
    { _id: 'SECRETLINKID2', slateId: 'slateA2', on: false },
    { _id: 'SECRETLINKID3', slateId: 'slateB1', on: true },
  ]) await world.db.sharedLinks.insertOne(row)
  const { bytes, skipped } = await exportBytes(world, world.A)
  const { records } = await lines(bytes)
  assert.deepEqual(records.filter((record) => record.s === 'sharedLinks'), [{ t: 'skip', s: 'sharedLinks', id: 'slateA1', reason: 'stays_here' }])
  assert.deepEqual(skipped.filter((entry) => entry.s === 'sharedLinks').length, 1)
  assert.equal(gunzipSync(bytes).toString('utf8').includes('SECRETLINKID'), false)
  const { report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.sections.sharedLinks, { created: 0, skipped: 1 })
  assert.equal(world.db.sharedLinks.docs().length, 3)
  // a server without shared links writes the archive it always did
  assert.equal((await lines(plain.bytes)).records.some((record) => record.s === 'sharedLinks'), false)
})

test('the round trip: an export imports as a new hidden team with new ids, private slates, rules off and no secrets', async () => {
  const world = seed()
  const { bytes } = await exportBytes(world, world.A, { passphrase: 'correct horse battery staple', logN: 14, signer: signer() })
  const exported = await lines(bytes, { passphrase: 'correct horse battery staple' })
  const before = structuredClone(world.db.slates.docs())
  const importer = importerFor(world)
  const { importId, report, state } = await importer.importArchive(readArchive(from(bytes), { passphrase: 'correct horse battery staple' }), { actorUserId: world.root })
  assert.equal(state, 'pending')
  const team = world.db.organizations.docs().find((org) => org.teamImportId === importId)
  assert.ok(team.hidden)
  assert.notEqual(team._id, world.A)
  assert.equal(team.name, 'Acme')
  assert.equal(report.team.name, 'Acme')
  assert.equal(report.source.signerKnown, false)
  assert.ok(report.source.signer)

  // Every source id is new; nothing of Acme or Beta changed.
  const imported = world.db.slates.docs().filter((slate) => slate.teamImportId === importId)
  assert.equal(imported.length, 2)
  for (const slate of imported) {
    assert.ok(!['slateA1', 'slateA2', 'slateB1'].includes(slate._id))
    assert.ok(!['aaaa000001', 'aaaa000002'].includes(slate.shareId))
    assert.equal(slate.orgId, team._id)
    assert.equal(slate.options.id, slate._id)
    assert.deepEqual([slate.options.isPrivate, slate.options.isPublic, slate.options.isUnlisted], [true, false, false])
    assert.equal(slate.isTemplate, undefined)
    assert.equal(slate.options.isTemplate, undefined)
    assert.equal(slate.options.templateApproved, undefined)
  }
  for (const original of before) assert.deepEqual(world.db.slates.docs().find((slate) => slate._id === original._id), original)

  // People are placeholders: no sign-in, no address an account is found by, the team's roles only.
  const people = world.db.users.docs().filter((user) => user.teamImportId === importId)
  assert.deepEqual(people.map((p) => [p.profile.firstName, p.emails, p.services, p.isOrgOwner]), [['Alice', [], undefined, true], ['Bob', [], undefined, false]])
  const roles = world.db.permissions.docs().filter((row) => row.teamImportId === importId)
  assert.deepEqual(roles.map((row) => [row.claimId, row.orgId]).sort(), [['admin', team._id], ['canViewUsers', team._id]])
  assert.equal(team.createdByUserId, people.find((p) => p.isOrgOwner)._id)

  // Content survives: equal hashes, the picture stored anew and pointed at, the slate link rewritten.
  const roadmap = imported.find((slate) => slate.options.name === 'Roadmap')
  const notes = imported.find((slate) => slate.options.name === 'Notes')
  const newPicture = roadmap.nodes[0].options.image
  assert.notEqual(newPicture, `${CLOUD}/${world.aliceFile}`)
  assert.ok(world.files.get(newPicture.slice(CLOUD.length + 1)).equals(PNG))
  assert.ok(newPicture.includes(`/u_${roadmap.userId}_`))
  assert.equal(roadmap.nodes[1].options.link, `${APP}/canvas/${notes.shareId}`)
  assert.equal(notes.nodes[0].options.image, `${CLOUD}/${world.carolFile}`, 'another team\'s picture keeps its address')
  assert.equal(roadmap.userId, people.find((p) => p.profile.firstName === 'Alice')._id)
  assert.equal(notes.userId, people.find((p) => p.profile.firstName === 'Bob')._id)
  const sha = (await import('node:crypto')).createHash('sha256').update(PNG).digest('hex')
  const names = (url) => (url === newPicture ? 'sbx-file:' + sha : url)
  const sent = exported.records.find((record) => record.s === 'slates' && record.d.options.name === 'Roadmap')
  // The rules were switched off on arrival: with them on again the content is what was sent.
  const rulesOn = structuredClone(roadmap)
  for (const rule of rulesOn.creative.model.behaviour.rules) rule.on = true
  assert.equal(contentHash(rulesOn, names), sent.h)
  assert.deepEqual(roadmap.creative.model.behaviour.rules.map((rule) => rule.on), [false])
  assert.equal(report.rulesSwitchedOff, 1)
  assert.deepEqual(report.slates.map((s) => s.contentHash).sort(), exported.records.filter((r) => r.s === 'slates').map((r) => r.h).sort())

  // What hangs off the slates follows them.
  const comment = world.db.comments.docs().find((row) => row.teamImportId === importId)
  assert.equal(comment.slateId, roadmap._id)
  assert.equal(comment.createdByUserId, notes.userId)
  assert.deepEqual(comment.mentionedTeamMembers, [roadmap.userId])
  const version = world.db.snapshots.docs().find((row) => row.teamImportId === importId)
  assert.equal(version.slateId, roadmap._id)
  assert.ok(version.snapshot.includes(newPicture))
  const presentation = world.db.presentations.docs().find((row) => row.teamImportId === importId)
  assert.deepEqual([presentation.slateShareId, presentation.isPublic, presentation.isPublished, presentation.orgId], [roadmap.shareId, false, false, team._id])
  const grants = world.db.slateAccess.docs().filter((row) => row.teamImportId === importId)
  assert.equal(grants.length, 2)
  for (const grant of grants) assert.ok(!String(grant.accessKey).startsWith('LINKKEY'))
  assert.equal(world.db.orgSettings.docs().find((row) => row.teamImportId === importId).orgId, team._id)

  // AI without keys and only on a public address; tokens listed, never made.
  const keys = world.db.providerKeys.docs().filter((row) => row.teamImportId === importId)
  assert.deepEqual(keys.map((k) => [k.name, k.ownerId, k.cipher]), [['ours', team._id, null]])
  assert.deepEqual(report.ai.skipped, [{ name: 'office', reason: 'not_public' }])
  assert.deepEqual(world.db.aiChoices.docs().find((row) => row.teamImportId === importId).use, { chat: 'team:ours', vision: 'builtin' })
  assert.deepEqual(report.tokens, [{ person: 'Alice A', name: 'CI bot', scopes: ['slates:read'] }])
  assert.equal(world.db.apiTokens.docs().length, 2)
  assert.equal(report.sections.events.skipped, 1)

  // Nothing secret anywhere the import wrote.
  const written = JSON.stringify(Object.fromEntries(Object.entries(world.db).map(([name, c]) => [name, c.docs().filter((row) => row.teamImportId === importId)])))
  for (const secret of SECRETS) assert.equal(written.includes(secret), false)
  // The report never carries a source id back.
  assert.equal(JSON.stringify(report).includes(world.alice), false)
})

test('confirm makes the team live and gives slates back their visibility; discard removes everything the import wrote', async () => {
  const world = seed()
  const { bytes } = await exportBytes(world, world.A)
  const sent = []
  // a discard deletes the imported slates for good: each is recorded (server/deleted-slates) while it is still there
  const recorded = []
  const recordDeleted = async (rows) => {
    for (const row of rows) assert.ok(world.db.slates.docs().some((slate) => slate._id === row._id), `${row._id} recorded before it is removed`)
    recorded.push(...rows.map(({ _id, shareId }) => ({ _id, shareId })))
  }
  const importer = importerFor(world, { recordDeleted, invite: async (user) => (sent.push(user.importPlaceholder.email), user.importPlaceholder.email === 'bob@acme.test' ? 'needs_consent' : 'sent') })
  const first = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const second = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.notEqual(first.importId, second.importId)
  const filesBefore = world.files.size

  const confirmed = await importer.confirm(first.importId, { invite: true })
  assert.deepEqual(confirmed.invited, { sent: 1, needsConsent: ['bob@acme.test'], mailDisabled: 0, unverified: [] })
  const team = world.db.organizations.docs().find((org) => org._id === confirmed.teamId)
  assert.equal(team.hidden, undefined)
  const roadmap = world.db.slates.docs().find((slate) => slate.teamImportId === first.importId && slate.options.name === 'Roadmap')
  assert.deepEqual([roadmap.options.isPublic, roadmap.options.isPrivate], [true, false])
  assert.equal(world.db.presentations.docs().find((row) => row.teamImportId === first.importId).isPublished, true)
  await assert.rejects(importer.confirm(first.importId), { code: 'not_pending' })
  await assert.rejects(importer.discard(first.importId), { code: 'not_pending' })

  const discarded = world.db.slates.docs().filter((slate) => slate.teamImportId === second.importId).map(({ _id, shareId }) => ({ _id, shareId }))
  assert.equal(discarded.length, 2)
  await importer.discard(second.importId)
  assert.deepEqual(recorded, discarded, 'the discarded slates, ids and share ids, and nothing of the confirmed import')
  for (const [name, collection] of Object.entries(world.db))
    if (name !== 'imports') assert.equal(collection.docs().filter((row) => row.teamImportId === second.importId || row.importId === second.importId).length, 0, name)
  assert.equal(world.files.size, filesBefore - 1, 'the discarded import\'s stored file is deleted')
  assert.equal((await importer.get(second.importId)).state, 'discarded')
  // The confirmed one is untouched.
  assert.equal(world.db.slates.docs().filter((slate) => slate.teamImportId === first.importId).length, 2)
  await assert.rejects(importer.discard('nope'), { code: 'not_found' })
})

test('words kept for one person alone are in no file, nor their versions; the team\'s other versions are', async () => {
  const world = seed()
  const row = (_id, more) => world.db.snapshots.rows.set(_id, { _id, slateId: 'slateA1', userId: world.alice, snapshot: JSON.stringify({ nodes: [], options: { name: `version ${_id}` } }), created: new Date(2000), ...more })
  row('w1', { kept: 'words', words: [{ id: 'n1', text: 'only Alice sees this', at: 1 }] })
  row('w2', { kept: 'words', userId: world.bob, words: [{ id: 'n1', text: 'only Bob sees this', at: 1 }] })
  row('e1', { kept: 'emptied' })
  row('e2', { kept: null })
  const { bytes } = await exportBytes(world, world.A)
  const rows = []
  for await (const one of readArchive(from(bytes))) rows.push(one)
  const all = JSON.stringify(rows)
  assert.deepEqual(['version e1', 'version e2'].map((words) => all.includes(words)), [true, true])
  assert.deepEqual(['only Alice', 'only Bob', 'version w1', 'version w2'].map((words) => all.includes(words)), [false, false, false, false])
})

test('an imported version names the new slate and its share link, never the source\'s', async () => {
  const world = seed()
  const source = world.db.slates.docs().find((slate) => slate._id === 'slateA1')
  // A version is the whole slate as it was, kept as one JSON string.
  world.db.snapshots.rows.set('v3', { _id: 'v3', slateId: 'slateA1', userId: world.alice, snapshot: JSON.stringify(source), created: new Date(2000) })
  const { bytes } = await exportBytes(world, world.A)
  const importer = importerFor(world)
  const { importId } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const roadmap = world.db.slates.docs().find((slate) => slate.teamImportId === importId && slate.options.name === 'Roadmap')
  const versions = world.db.snapshots.docs().filter((row) => row.teamImportId === importId)
  assert.equal(versions.length, 2)
  const whole = JSON.parse(versions.find((row) => row.snapshot.includes('"nodes"')).snapshot)
  assert.equal(whole.options.id, roadmap._id)
  assert.equal(whole.shareId, roadmap.shareId)
  assert.equal(whole._id, roadmap._id)
  assert.equal(whole.userId, roadmap.userId)
  assert.notEqual(whole.orgId, world.A)
  // The ids and links inside it are rewritten like the slate's own.
  assert.equal(whole.nodes[1].options.link, roadmap.nodes[1].options.link)
  assert.equal(whole.nodes[0].options.image, roadmap.nodes[0].options.image)
  for (const sourceId of ['slateA1', 'aaaa000001', 'aaaa000002', world.alice, world.A]) assert.equal(versions.some((row) => row.snapshot.includes(sourceId)), false, sourceId)
  // A version that is not JSON keeps its text.
  const crafted = await craft([
    { t: 'doc', s: 'team', d: { name: 'T' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 's1', shareId: 'share00001' }] } },
    { t: 'doc', s: 'slates', d: { _id: 's1', shareId: 'share00001', options: { name: 'One' }, nodes: [] } },
    { t: 'doc', s: 'versions', d: { _id: 'v1', slateId: 's1', snapshot: 'plain words' } },
  ])
  const second = await importer.importArchive(readArchive(from(crafted)), { actorUserId: world.root })
  assert.equal(world.db.snapshots.docs().find((row) => row.teamImportId === second.importId).snapshot, 'plain words')
})

test('an old version\'s content is checked at every level, whatever its keys are named', async () => {
  const world = seed()
  const texts = ['{"a":{"$gt":1}}', '{"a":{"b.c":1}}', '{"a":{"__proto__":{},"$gt":1}}', '{"a":{"__proto__":{"x":1}}}', '{"__proto__":{},"$gt":1}', '{"__proto__":{"$gt":1}}', '{"nodes":[{"__proto__":{"$gt":1}}]}',
    '{"a":{"constructor":{"x":1},"$gt":1}}']
  const kept = '{"nodes":[{"constructor":"a","prototype":{"x":1},"toString":2}]}'
  // (as it is stored: a note whose values stand beside its settings has them in its settings, readable-slate.mjs)
  const stored = '{"nodes":[{"options":{"constructor":"a","prototype":{"x":1},"toString":2},"relationships":{"associations":[]}}]}'
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 't1', name: 'Versions' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 's1', shareId: 'share00001' }] } },
    { t: 'doc', s: 'slates', d: { _id: 's1', shareId: 'share00001', options: { name: 'One' }, nodes: [] } },
    ...[...texts, kept].map((snapshot, i) => ({ t: 'doc', s: 'versions', d: { _id: `v${i}`, slateId: 's1', snapshot } })),
  ])
  const { importId, report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.skipped.filter((row) => row.section === 'versions').map((row) => [row.id, row.reason]), texts.map((_, i) => [`v${i}`, 'unsafe_keys']))
  assert.deepEqual(world.db.snapshots.docs().filter((row) => row.teamImportId === importId).map((row) => row.snapshot), [stored])
})

test('inviting imported people: any letter case of an existing address needs consent, and unverified addresses wait for the administrator', async () => {
  const world = seed()
  // Alice's account here is stored with capitals; the archive lowercases every address.
  world.db.users.rows.get(world.alice).emails = [{ address: 'Alice@Acme.test', verified: true }]
  const { bytes } = await exportBytes(world, world.A)
  const mails = []
  let mail = true
  const invite = createPlaceholderInvite({ users: world.db.users, mailAvailable: () => mail, sendEnrollment: async (userId, email) => mails.push([userId, email]) })
  const importer = importerFor(world, { invite })
  const { importId } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  // As if the archive came from another server: Bob has no account here.
  world.db.users.rows.get(world.bob).emails = [{ address: 'robert@elsewhere.test', verified: true }]
  const placeholders = world.db.users.docs().filter((user) => user.teamImportId === importId)
  const placeholderOf = (email) => placeholders.find((user) => user.importPlaceholder.email === email)
  assert.equal(placeholderOf('alice@acme.test').importPlaceholder.emailVerified, true)
  assert.equal(placeholderOf('bob@acme.test').importPlaceholder.emailVerified, false)

  const confirmed = await importer.confirm(importId, { invite: true })
  assert.deepEqual(confirmed.invited, { sent: 0, needsConsent: ['alice@acme.test'], mailDisabled: 0, unverified: ['bob@acme.test'] })
  assert.deepEqual(mails, [])
  // Nobody was given an address: Alice's account stays the only one with hers, in any case.
  for (const user of world.db.users.docs().filter((row) => row.teamImportId === importId)) assert.deepEqual(user.emails, [])
  assert.equal(world.db.users.docs().filter((user) => (user.emails || []).some((e) => e.address.toLowerCase() === 'alice@acme.test')).length, 1)
  assert.equal((await importer.get(importId)).invited.unverified[0], 'bob@acme.test')

  // The administrator checked Bob's address: only then is he invited.
  await assert.rejects(importer.inviteAddress(importId, 'nobody@acme.test'), { code: 'person_not_found' })
  mail = false
  assert.equal((await importer.inviteAddress(importId, 'bob@acme.test')).outcome, 'mail_disabled')
  assert.deepEqual((await importer.get(importId)).invited.unverified, ['bob@acme.test'])
  mail = true
  const sent = await importer.inviteAddress(importId, ' BOB@acme.test ')
  assert.deepEqual(sent, { importId, email: 'bob@acme.test', outcome: 'sent' })
  const bob = placeholderOf('bob@acme.test')
  assert.deepEqual(mails, [[bob._id, 'bob@acme.test']])
  assert.deepEqual(world.db.users.docs().find((user) => user._id === bob._id).emails, [{ address: 'bob@acme.test', verified: false }])
  const record = await importer.get(importId)
  assert.deepEqual([record.invited.sent, record.invited.unverified], [1, []])
  assert.equal((await importer.inviteAddress(importId, 'bob@acme.test')).outcome, 'already_invited')
  assert.equal(mails.length, 1)

  // A pending import invites no one.
  const pending = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  await assert.rejects(importer.inviteAddress(pending.importId, 'bob@acme.test'), { code: 'not_confirmed' })
})

test('an address another account takes between the check and the write is given back', async () => {
  const world = seed()
  const placeholder = { _id: 'P0000000000000001', orgId: 'x', emails: [], importPlaceholder: { importId: 'i', email: 'dana@acme.test', emailVerified: true } }
  world.db.users.rows.set(placeholder._id, structuredClone(placeholder))
  const mails = []
  const users = {
    ...world.db.users,
    // The other account arrives while the placeholder's address is written.
    async updateOne(selector, update) {
      const result = await world.db.users.updateOne(selector, update)
      if (update.$set?.emails?.length) world.db.users.rows.set('other', { _id: 'other', emails: [{ address: 'DANA@acme.test', verified: false }] })
      return result
    },
  }
  const invite = createPlaceholderInvite({ users, mailAvailable: () => true, sendEnrollment: async (...args) => mails.push(args) })
  assert.equal(await invite(placeholder), 'needs_consent')
  assert.deepEqual(world.db.users.rows.get(placeholder._id).emails, [])
  assert.deepEqual(mails, [])
})

test('a pending import nobody confirms is purged after 14 days', async () => {
  const world = seed()
  let clock = Date.parse('2026-11-01T00:00:00Z')
  const importer = importerFor(world, { now: () => clock })
  const { bytes } = await exportBytes(world, world.A)
  const { importId } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  clock += 13 * 86400000
  assert.deepEqual(await importer.purge(), { purged: 0 })
  clock += 2 * 86400000
  assert.deepEqual(await importer.purge(), { purged: 1 })
  assert.equal((await importer.get(importId)).state, 'discarded')
  assert.equal(world.db.slates.docs().filter((slate) => slate.teamImportId === importId).length, 0)
})

// A hand-made archive: what a hostile self-host admin could send.
async function craft(records, options) {
  return collect(writeArchive((async function* () { yield* records })(), { head: { createdAt: 'now', source: { instance: 'https://evil.test' } }, ...options }))
}

test('an imported team has one owner, whoever else its file calls one', async () => {
  const world = seed()
  const importer = importerFor(world)
  const person = (id, more) => ({ t: 'doc', s: 'members', d: { _id: id, email: id + '@acme.test', firstName: id, roles: [], ...more } })
  for (const people of [[person('ann', { owner: true, roles: ['admin'] }), person('bob', { owner: true })], [person('cy'), person('ann', { owner: true }), person('bob', { owner: true, roles: ['admin'] })]]) {
    const { report } = await importer.importArchive(readArchive(from(await craft([{ t: 'doc', s: 'team', d: { _id: 'orgX', name: 'Acme' } }, ...people, { t: 'doc', s: 'index', d: { slates: [] } }]))), { actorUserId: world.root })
    assert.deepEqual(world.db.users.docs().filter((user) => user.orgId === report.team.id && user.isOrgOwner).map((user) => user.profile.firstName), ['ann'])
    assert.deepEqual(report.people.filter((one) => one.owner).map((one) => one.name), ['ann'])
    assert.equal(world.db.permissions.docs().filter((row) => row.orgId === report.team.id).length, 1, 'a role someone had stays')
  }
})

test('sharing: everyone has the role on a moved slate that they had, whoever its entries name', async () => {
  const source = seed()
  const model = source.db.slates.docs().find((slate) => slate._id === 'slateA1')
  const [alice, bob] = [model.userId, source.db.comments.docs().find((row) => row._id === 'c1').createdByUserId]
  const sets = [[], [['READ']], [['EDIT']], [['READ', 'gone']], [['EDIT', 'gone']], [['NONE', 'gone']], [['READ', bob]], [['EDIT', bob]], [['READ'], ['EDIT', 'gone']], [['EDIT'], ['READ', 'gone']], [['EDIT'], ['READ', bob]], [['READ'], ['EDIT']], [['odd']], [['odd', 'gone']], [['odd', bob]]]
  const cases = []
  for (const type of ['private', 'unlisted', 'public']) for (const set of sets) {
    const id = 'share' + cases.length
    const slate = { ...structuredClone(model), _id: id, shareId: 'zz' + id, userId: alice, options: { id, name: 'About ' + id, isPrivate: type === 'private', isUnlisted: type === 'unlisted', isPublic: type === 'public' } }
    const rows = set.map(([role, userId], i) => ({ _id: id + '-' + i, slateId: id, type, slateAccessPermissionId: role, accessKey: 'k' + id + i, ...(userId && { userId }) }))
    await source.db.slates.insertOne(slate)
    for (const row of rows) await source.db.slateAccess.insertOne(row)
    cases.push({ id, type, set, slate, rows })
  }
  const to = { ...seed(), db: memoryDb() }
  const importer = importerFor(to)
  const { importId, report } = await importer.importArchive(readArchive(from((await exportBytes(source, model.orgId)).bytes)), { actorUserId: 'someoneElse' })
  await importer.confirm(importId, { invite: false }) // public and unlisted again from here
  const moved = to.db.slates.docs()
  const seat = to.db.users.docs().find((user) => user.importPlaceholder?.sourceId === bob)
  const was = source.db.users.docs().find((user) => user._id === bob)
  for (const { id, type, set, slate, rows } of cases) {
    const here = moved.find((other) => other.options.name === 'About ' + id)
    const there = to.db.slateAccess.docs().filter((row) => row.slateId === here._id)
    const people = [['a stranger', { _id: 'stranger' }, { _id: 'stranger' }], ['nobody signed in', null, null], ['a member', was, { ...seat, orgId: here.orgId }]]
    // a public slate loses an entry with a role we don't know, and is then read by everyone (public-slate-read.test.mjs)
    const everyone = type === 'public' && set.some(([role]) => role === 'odd') ? 'READ' : null
    for (const [who, before, after] of people) assert.equal(resolveSlateRole(here, after, false, there), everyone ?? resolveSlateRole(slate, before, false, rows), `${who} on a ${type} slate with ${JSON.stringify(set)}`)
    assert.ok(there.every((row) => !row.userId || row.userId === seat._id || !to.db.users.docs().some((user) => user._id === row.userId)))
    assert.ok(there.every((row) => row.teamImportId === importId && row.userId !== 'gone'))
  }
  const left = report.skipped.filter((entry) => entry.section === 'links' && entry.id.startsWith('share'))
  // (the link for everyone on an unlisted slate is listed with that slate: its link was not moved)
  assert.equal(left.length, 3 * 8 - 1, 'each entry that names nobody who came, or has no role we know, is listed')
})

test('a hostile archive cannot choose ids, take over documents, smuggle secrets or grant server rights', async () => {
  const world = seed()
  const before = { slates: world.db.slates.docs(), users: world.db.users.docs(), orgs: world.db.organizations.docs(), grants: world.db.slateAccess.docs() }
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: world.B, name: 'Beta' } },
    { t: 'doc', s: 'members', d: { _id: world.carol, email: 'carol@beta.test', firstName: 'Carol', roles: ['admin'], owner: true } },
    { t: 'doc', s: 'members', d: { _id: 'm2', email: 'x@evil.test', firstName: 'Root', roles: ['uberMensch'] } },
    { t: 'doc', s: 'members', d: { _id: 'm3', email: 'y@evil.test', firstName: 'Sneaky', services: { password: { bcrypt: 'x' } } } },
    { t: 'doc', s: 'members', d: { _id: 'm4', email: 'z@evil.test', firstName: 'Dollar', roles: [], $where: 'x' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'slateB1', shareId: 'bbbb000001' }, { id: 'slateA1', shareId: 'aaaa000001' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'slateB1', shareId: 'bbbb000001', userId: world.carol, orgId: world.B, options: { name: 'Overwritten?', url_name: 'aaaa000001', accessKey: 'aaaa000001' }, nodes: [] } },
    { t: 'doc', s: 'slates', d: { _id: 'slateA1', shareId: 'aaaa000001', userId: world.alice, orgId: world.A, options: { name: 'Bad keys' }, nodes: [{ $gt: 1 }] } },
    { t: 'doc', s: 'slates', d: { _id: 'slateX', options: { name: 'Not listed' } } },
    { t: 'doc', s: 'comments', d: { _id: 'c2', slateId: 'slateB1', text: 'hi', orgId: world.A, teamImportId: 'someone-else' } },
    { t: 'doc', s: 'links', d: { slateId: 'slateB1', type: 'public', role: 'EDIT', userId: world.alice } },
  ])
  const importer = importerFor(world)
  const { importId, report } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  // Beta's slate, people, team and grants are exactly as they were.
  assert.deepEqual(world.db.slates.docs().filter((s) => !s.teamImportId), before.slates)
  assert.deepEqual(world.db.users.docs().filter((u) => !u.teamImportId), before.users)
  assert.deepEqual(world.db.organizations.docs().filter((o) => !o.teamImportId), before.orgs)
  assert.deepEqual(world.db.slateAccess.docs().filter((g) => !g.teamImportId), before.grants)
  const made = world.db.slates.docs().filter((slate) => slate.teamImportId === importId)
  assert.deepEqual(made.map((s) => s.options.name), ['Overwritten?'])
  assert.notEqual(made[0]._id, 'slateB1')
  assert.notEqual(made[0].shareId, 'bbbb000001')
  // its address here is a new one
  assert.ok(!('url_name' in made[0].options) && !('accessKey' in made[0].options))
  const reasons = Object.fromEntries(report.skipped.map((row) => [row.id, row.reason]))
  assert.equal(reasons.m2, 'role_refused')
  assert.equal(reasons.m3, 'carries_secrets')
  assert.equal(reasons.m4, 'unexpected_fields')
  assert.equal(reasons.slateA1, 'unsafe_keys')
  assert.equal(reasons.slateX, 'not_listed')
  // No server-wide claim, no claim outside the new team.
  const claims = world.db.permissions.docs().filter((row) => row.teamImportId === importId)
  assert.deepEqual(claims.map((row) => row.claimId), ['admin'])
  assert.ok(claims.every((row) => row.orgId === made[0].orgId))
  // The comment belongs to the import, not to whoever it named.
  const comment = world.db.comments.docs().find((row) => row.teamImportId === importId)
  assert.equal(comment.orgId, undefined)
  assert.equal(comment.slateId, made[0]._id)
  // A grant for a person the archive did not bring is dropped, never given to a person here.
  assert.equal(world.db.slateAccess.docs().filter((row) => row.teamImportId === importId).length, 0)
  // The report says nothing about whether an id it named exists here.
  assert.equal(JSON.stringify(report).includes('exists'), false)
})

test('an imported slate has no custom address and no published course; how a course slate is shown stays', async () => {
  const world = seed()
  const learn = { compiled: true, itemId: 'a-course', version: 3, key: 'era' }
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'team-in', name: 'Moving' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'one', shareId: 'c0c0c0c0c1' }, { id: 'two', shareId: 'c0c0c0c0c2' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'one', shareId: 'c0c0c0c0c1', options: { name: 'One', url_name: 'Lk7pQ2xz', learn, isUnlisted: true, viewPort: { showGrid: true } }, nodes: [] } },
    { t: 'doc', s: 'slates', d: { _id: 'two', shareId: 'c0c0c0c0c2', options: { name: 'Two', url_name: { a: 1 }, learn: 'odd' }, nodes: [] } },
  ])
  const importer = importerFor(world)
  const { importId, report } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.skipped, [])
  const stored = (name) => world.db.slates.docs().find((slate) => slate.teamImportId === importId && slate.options.name === name)
  // before it is confirmed, and after
  for (const confirm of [false, true]) {
    if (confirm) await importer.confirm(importId)
    const { options } = stored('One')
    assert.equal('url_name' in options, false)
    assert.deepEqual(options.learn, { compiled: true, version: 3, key: 'era' })
    assert.deepEqual(options.viewPort, { showGrid: true })
    assert.equal(options.isUnlisted === true, confirm, 'its own sharing comes back on confirm')
    assert.equal('url_name' in stored('Two').options, false)
  }
})

test('an imported slate is in no project, and keeps nothing of where it was but the slate above it that came along', async () => {
  const world = seed()
  const w = projectWorld()
  const { projectId } = await w.core.create(w.person('ana'), { name: 'Platform' })
  await w.slate('own', 'ana', projectId)
  const before = { projectId, sharingRevision: 9, formerOwnerId: 'someone', livePresentation: { sessionId: 'x' }, archivedDate: 5, heldOwnerId: 'someone', held: { classId: 'c1', projectId }, leftFrom: 'c1', studentTouched: true }
  const kept = { name: 'One', level: 'Containers', startTalk: { brief: 'A plan', state: 'talk', v: 1 }, styleOriginal: { nodes: [], options: { name: 'Before' } }, viewPort: { showGrid: true } }
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'team-in', name: 'Moving' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'one', shareId: 'c0c0c0c0c1' }, { id: 'two', shareId: 'c0c0c0c0c2' }, { id: 'three', shareId: 'c0c0c0c0c3' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'one', shareId: 'c0c0c0c0c1', ...before, description: 'Kept', options: { ...kept, accessKey: 'k1', up: { shareId: 'c0c0c0c0c2' } }, nodes: [] } },
    { t: 'doc', s: 'slates', d: { _id: 'two', shareId: 'c0c0c0c0c2', options: { name: 'Two', up: { shareId: 's-own' } }, nodes: [] } },
    { t: 'doc', s: 'slates', d: { _id: 'three', shareId: 'c0c0c0c0c3', projectId, options: { name: 'Three', up: 'c0c0c0c0c2' }, nodes: [] } },
  ])
  const importer = importerFor(world)
  const { importId, report } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.skipped, [])
  for (const confirm of [false, true]) {
    if (confirm) await importer.confirm(importId)
    const arrived = world.db.slates.docs().filter((slate) => slate.teamImportId === importId)
    const [one, two, three] = ['One', 'Two', 'Three'].map((name) => arrived.find((slate) => slate.options.name === name))
    for (const slate of [one, two, three]) for (const key of Object.keys(before)) assert.equal(key in slate, false, `${slate.options.name} ${key}`)
    assert.equal(one.description, 'Kept')
    for (const [key, value] of Object.entries(kept)) assert.deepEqual(one.options[key], value, key)
    assert.equal('accessKey' in one.options, false)
    assert.deepEqual(one.options.up, { shareId: two.shareId }, 'the slate above it came along')
    assert.deepEqual(['up' in two.options, 'up' in three.options], [false, false])
    // among the project's own slates it is not listed, and the project's people have no role on it
    if (!confirm) for (const slate of arrived) await w.slates.insertOne(structuredClone(slate))
    assert.deepEqual((await w.core.listItems(w.person('ana'), projectId)).map((slate) => slate.shareId), ['s-own'])
    for (const slate of arrived) assert.equal(await w.access.slateProjectRole(slate, { _id: 'ana', orgId: 't1' }), null)
  }
})

test('the team style, the slates and the presentations of an archive are kept as plain values', async () => {
  const world = seed()
  const odd = 'red;x:y'
  const setting = (d) => ({ t: 'doc', s: 'settings', d })
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'teamZ', name: 'Zed' } },
    { t: 'doc', s: 'members', d: { _id: 'z1', email: 'z@zed.test', firstName: 'Zoe', roles: ['admin'], owner: true } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'slateZ1', shareId: 'zzzz000001' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'slateZ1', shareId: 'zzzz000001', userId: 'z1', orgId: 'teamZ', options: { name: 'Z' }, nodes: [] } },
    { t: 'doc', s: 'presentations', d: { _id: 'pz', slateShareId: 'zzzz000001', name: odd, slateJSON: JSON.stringify({ options: {}, nodes: [{ options: { id: 'a', text: odd, backgroundColor: odd } }] }) } },
    setting({ _id: 'k1', type: 'preset', intentionId: 'default', value: { presentationMenuBgColorKey: odd, presentationControlsColorKey: [odd], categoryFont: 'x"}a{b:c', noteFont: 'Lora' } }),
    setting({ _id: 'k2', type: 'color', value: { name: 'Ink', value: '#111111', role: 'primary' } }),
    setting({ _id: 'k3', type: 'logo', value: { logoType: 'squareLogo', name: 'x', url: 'https://elsewhere.example/x.png' } }),
  ])
  const { importId, report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const kept = world.db.orgSettings.docs().filter((row) => row.teamImportId === importId)
  assert.deepEqual(kept.map((row) => row.type), ['preset', 'color'])
  const { presentationMenuBgColorKey, presentationControlsColorKey, categoryFont, noteFont } = kept[0].value
  assert.deepEqual([presentationMenuBgColorKey, presentationControlsColorKey, categoryFont, noteFont], [null, null, null, 'Lora'])
  assert.deepEqual(kept[1].value, { name: 'Ink', value: '#111111', role: 'primary' })
  assert.equal(report.skipped.find((row) => row.id === 'k3').reason, 'logo_elsewhere')
  const deck = world.db.presentations.docs().find((row) => row.teamImportId === importId)
  assert.equal(deck.name, odd)
  assert.deepEqual(JSON.parse(deck.slateJSON).nodes[0].options, { id: 'a', text: odd, backgroundColor: '#ffffff' })
})

test("an archive's drawing that is more than a slate draws at once is left out; its note comes in", async () => {
  const world = seed()
  const nodes = [{ options: { id: 'a', text: 'kept', svgContent: OVER } }, { options: { id: 'b', text: 'too', svgContent: UNDER } }]
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'teamZ', name: 'Zed' } },
    { t: 'doc', s: 'members', d: { _id: 'z1', email: 'z@zed.test', firstName: 'Zoe', roles: ['admin'], owner: true } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'slateZ1', shareId: 'zzzz000001' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'slateZ1', shareId: 'zzzz000001', userId: 'z1', orgId: 'teamZ', options: { name: 'Z' }, nodes } },
    { t: 'doc', s: 'versions', d: { _id: 'v1', slateId: 'slateZ1', snapshot: JSON.stringify({ options: { name: 'Z' }, nodes }) } },
  ])
  // (stored by the save core, as team-export/meteor.js has it)
  const core = createSlateSaveCore({ slates: world.db.slates, events: memoryCollection() })
  const { importId } = await importerFor(world, { createSlate: (row, actor) => core.create({ row, actor, source: 'import' }) }).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const slate = world.db.slates.docs().find((row) => row.teamImportId === importId)
  const version = world.db.snapshots.docs().find((row) => row.slateId === slate._id)
  for (const kept of [slate, JSON.parse(version.snapshot)]) assert.deepEqual(kept.nodes.map(({ options }) => [options.text, options.svgContent]), [['kept', undefined], ['too', UNDER]])
})

test('an archive out of order, without its team or with a damaged file is refused and leaves nothing behind', async () => {
  const world = seed()
  const count = () => Object.entries(world.db).filter(([name]) => name !== 'imports').reduce((sum, [, c]) => sum + c.docs().length, 0)
  const start = count()
  const files = world.files.size
  const cases = [
    [[{ t: 'doc', s: 'members', d: { _id: 'm1', firstName: 'A' } }], 'team_missing'],
    [[{ t: 'doc', s: 'team', d: { name: 'T' } }, { t: 'doc', s: 'index', d: { slates: [] } }, { t: 'doc', s: 'members', d: { _id: 'm1' } }], 'out_of_order'],
    [[{ t: 'doc', s: 'team', d: { name: 'T' } }, { t: 'doc', s: 'nonsense', d: {} }], 'section_unknown'],
    [[{ t: 'doc', s: 'team', d: { name: 'T' } }, { t: 'file', d: { id: 'a'.repeat(32), url: 'https://x.test/a.png', ext: 'png', size: PNG.length, sha256: 'b'.repeat(64) } }, { t: 'chunk', id: 'a'.repeat(32), data: PNG.toString('base64') }], 'corrupt'],
    [[{ t: 'doc', s: 'team', d: { name: 'T' } }, { t: 'file', d: { id: 'a'.repeat(32), url: 'https://x.test/a.png', ext: 'png', size: 10, sha256: 'b'.repeat(64) } }], 'corrupt'],
  ]
  const importer = importerFor(world)
  for (const [records, code] of cases) {
    const bytes = await craft(records)
    await assert.rejects(importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root }), { code })
  }
  assert.equal(count(), start)
  assert.equal(world.files.size, files)
  assert.ok(world.db.imports.docs().every((row) => row.state === 'failed'))
  // A file the archive says is a picture but is not one is skipped, never stored.
  const sha = (await import('node:crypto')).createHash('sha256').update(Buffer.from('<html><script>x</script>')).digest('hex')
  const bad = await craft([
    { t: 'doc', s: 'team', d: { name: 'T' } },
    { t: 'file', d: { id: sha.slice(0, 32), url: 'https://x.test/a.png', ext: 'png', size: 24, sha256: sha } },
    { t: 'chunk', id: sha.slice(0, 32), data: Buffer.from('<html><script>x</script>').toString('base64') },
  ])
  const { report } = await importer.importArchive(readArchive(from(bad)), { actorUserId: world.root })
  assert.equal(report.skipped[0].reason, 'not_allowed_kind')
  assert.equal(world.files.size, files)
  // A busy server says nothing about the file: it is tried again, and when that never helps, the report names the file and why.
  const waits = []
  let made = 0
  const again = (codes) => importerFor(world, { newId: () => 'R' + String(++made).padStart(16, '0'), pause: async (ms) => { waits.push(ms) }, classifyFile: async (body, ext) => { const code = codes.shift(); if (code) throw Object.assign(new Error('x'), { code }); return { body, ext, type: 'image/png' } } }).importArchive(readArchive(from(bad)), { actorUserId: world.root })
  assert.deepEqual((await again(['busy', 'failed'])).report.skipped, [])
  assert.equal(waits.length, 2)
  assert.equal(world.files.size, files + 1)
  assert.deepEqual((await again(Array(9).fill('busy'))).report.skipped, [{ section: 'files', id: 'https://x.test/a.png', reason: 'server_busy' }])
  assert.equal(waits.length, 5)
  assert.equal((await again(['too-large'])).report.skipped[0].reason, 'too_large')
})

test('AI addresses on a private network are not public endpoints', () => {
  for (const url of ['https://api.openai.com/v1', 'https://llm.example.com']) assert.equal(isPublicEndpoint(url), true, url)
  for (const url of ['http://api.openai.com', 'https://localhost:8080', 'https://10.1.2.3', 'https://192.168.1.4/v1', 'https://172.20.0.1', 'https://169.254.169.254', 'https://ollama.local', 'https://gpu.internal', 'https://gpubox', 'https://[::1]/', 'https://user:pw@api.example.com', 'not a url'])
    assert.equal(isPublicEndpoint(url), false, url)
})

// ---- the one-time addresses, who may use them, and the actions ------------------------------

function transferWorld({ slatesShut } = {}) {
  const world = seed()
  const key = signer()
  const isServerAdmin = async (userId) => world.db.permissions.docs().some((row) => row.userId === userId && row.claimId === 'uberMensch')
  let clock = Date.parse('2026-11-22T00:00:00Z')
  const transfer = createTeamTransfer({
    exporter: exporterFor(world),
    importer: importerFor(world),
    tickets: createTicketStore({ collection: world.db.tickets, now: () => clock }),
    loadUser: (id) => world.db.users.findOne({ _id: id }),
    isTeamAdmin: async (user) => world.db.permissions.docs().some((row) => row.userId === user._id && row.orgId === user.orgId && row.claimId === 'admin'),
    isServerAdmin,
    ...(slatesShut && { slatesShut }),
    signer: () => key,
    instance: { origin: APP, name: 'Test' },
    now: () => clock,
  })
  return { ...world, transfer, tick: (ms) => (clock += ms) }
}

test('a team admin whose right does not reach every slate of the team (a school student\'s, roster/staff-reach.mjs) exports nothing', async () => {
  let shut = true
  const asked = []
  const w = transferWorld({ slatesShut: async (userId, orgId) => { asked.push([userId, orgId]); return shut } })
  await assert.rejects(w.transfer.startExport(w.alice), { code: 'team_admin_required' })
  assert.deepEqual(asked, [[w.alice, w.A]])
  // reached again (back on that roster): exported as ever, and asked again when the address is used
  shut = false
  const ticket = (await w.transfer.startExport(w.alice)).downloadUrl.split('/').pop()
  shut = true
  await assert.rejects(w.transfer.openExport(ticket, null), { code: 'team_admin_required' })
})

test('only a team admin exports, only their own team, once per address and only while it lasts', async () => {
  const w = transferWorld()
  await assert.rejects(w.transfer.startExport(w.bob), { code: 'team_admin_required' })
  await assert.rejects(w.transfer.startExport(w.root), { code: 'no_team' })
  await assert.rejects(w.transfer.startExport('ghost'), { code: 'forbidden' })
  const carol = await w.transfer.startExport(w.carol)
  assert.equal(carol.team.name, 'Beta')
  const alice = await w.transfer.startExport(w.alice)
  assert.deepEqual([alice.team.name, alice.members, alice.slates, alice.method], ['Acme', 2, 2, 'POST'])
  const ticket = alice.downloadUrl.split('/').pop()
  assert.ok(alice.downloadUrl.startsWith(APP + '/team-transfer/export/'))
  // The ticket is stored by its hash only.
  assert.equal(JSON.stringify(w.db.tickets.docs()).includes(ticket), false)
  // An export address is not an import address, and an import address is not an export address.
  await assert.rejects(w.transfer.receiveImport(ticket, from(Buffer.alloc(0))), { code: 'ticket_invalid' })
  const opened = await w.transfer.openExport(ticket, null)
  const text = gunzipSync(await collect(opened.stream)).toString('utf8')
  assert.ok(text.includes('Roadmap'))
  assert.equal(text.includes('Beta secret plans'), false)
  assert.match(opened.filename, /^acme-\d{4}-\d{2}-\d{2}\.sbxteam\.gz$/)
  await assert.rejects(w.transfer.openExport(ticket, null), { code: 'ticket_invalid' })
  // Expired, and a short passphrase.
  const late = (await w.transfer.startExport(w.alice)).downloadUrl.split('/').pop()
  w.tick(16 * 60 * 1000)
  await assert.rejects(w.transfer.openExport(late, null), { code: 'ticket_invalid' })
  const short = (await w.transfer.startExport(w.alice)).downloadUrl.split('/').pop()
  await assert.rejects(w.transfer.openExport(short, 'short'), { code: 'passphrase_invalid' })
  // An admin who moved to another team since asking gets nothing.
  const moved = (await w.transfer.startExport(w.alice)).downloadUrl.split('/').pop()
  await w.db.users.updateOne({ _id: w.alice }, { $set: { orgId: w.B } })
  await assert.rejects(w.transfer.openExport(moved, null), (error) => ['team_admin_required'].includes(error.code))
})

test('only a server administrator imports, lists, reads, confirms or discards', async () => {
  const w = transferWorld()
  for (const person of [w.carol, w.bob]) {
    await assert.rejects(w.transfer.startImport(person), { code: 'admin_required' })
    await assert.rejects(w.transfer.listImports(person), { code: 'admin_required' })
    await assert.rejects(w.transfer.confirmImport(person, 'x'), { code: 'admin_required' })
    await assert.rejects(w.transfer.discardImport(person, 'x'), { code: 'admin_required' })
  }
  const exported = await w.transfer.openExport((await w.transfer.startExport(w.alice)).downloadUrl.split('/').pop(), 'correct horse battery staple')
  const bytes = await collect(exported.stream)
  const start = await w.transfer.startImport(w.root)
  const ticket = start.uploadUrl.split('/').pop()
  const result = await w.transfer.receiveImport(ticket, from(bytes), 'correct horse battery staple')
  assert.equal(result.state, 'pending')
  assert.equal(result.report.source.signerKnown, false)
  await assert.rejects(w.transfer.receiveImport(ticket, from(bytes), 'correct horse battery staple'), { code: 'ticket_invalid' })
  const listed = await w.transfer.listImports(w.root)
  assert.equal(listed.length, 1)
  assert.equal((await w.transfer.getImport(w.root, result.importId)).report.team.name, 'Acme')
  await assert.rejects(w.transfer.getImport(w.carol, result.importId), { code: 'admin_required' })
})

test('the archive routes: download with a passphrase, upload the archive, get the report', async (t) => {
  const w = transferWorld()
  const app = express()
  app.use(express.json())
  mountTeamTransfer(app, w.transfer, { express })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  const local = (url) => base + new URL(url).pathname

  const { downloadUrl } = await w.transfer.startExport(w.alice)
  const download = await fetch(local(downloadUrl), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'passphrase=' + encodeURIComponent('correct horse battery staple') })
  assert.equal(download.status, 200)
  assert.equal(download.headers.get('content-type'), 'application/octet-stream')
  assert.match(download.headers.get('content-disposition'), /attachment; filename="acme-.*\.sbxteam"/)
  const archive = Buffer.from(await download.arrayBuffer())
  assert.equal(archive.subarray(0, 7).toString('latin1'), 'SBXTEAM')
  const again = await fetch(local(downloadUrl), { method: 'POST' })
  assert.equal(again.status, 404)
  assert.equal((await again.json()).error.code, 'ticket_invalid')

  const { uploadUrl } = await w.transfer.startImport(w.root)
  const wrongType = await fetch(local(uploadUrl), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  assert.equal(wrongType.status, 415)
  const upload = await fetch(local(uploadUrl), { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'slatebox-export-passphrase': 'correct horse battery staple' }, body: archive })
  assert.equal(upload.status, 201)
  const body = await upload.json()
  assert.equal(body.state, 'pending')
  assert.equal(body.report.team.name, 'Acme')
  assert.equal(body.report.sections.slates.created, 2)

  const { uploadUrl: second } = await w.transfer.startImport(w.root)
  const wrong = await fetch(local(second), { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'slatebox-export-passphrase': 'not the right passphrase' }, body: archive })
  assert.equal(wrong.status, 422)
  assert.equal((await wrong.json()).error.code, 'passphrase_wrong')
})

test('the connection an archive came through answers the next request, whether the archive was taken or refused', async (t) => {
  const app = express()
  const transfer = { async receiveImport(_ticket, body, passphrase) { for await (const _line of readArchive(body, { passphrase })); return { state: 'pending' } } }
  mountTeamTransfer(app, transfer, { express })
  app.get('/next', (_req, res) => res.send('here'))
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
  t.after(() => { agent.destroy(); return new Promise((resolve) => server.close(resolve)) })
  const ask = (method, path, headers = {}, body = undefined) => new Promise((resolve, reject) => {
    const req = http.request({ agent, host: '127.0.0.1', port: server.address().port, method, path, headers, timeout: 3000 }, (res) => {
      res.resume().on('end', () => resolve(res.statusCode))
    })
    req.on('timeout', () => req.destroy(new Error('no answer'))).on('error', reject).end(body)
  })
  // large enough that a refusal comes before all of it was read
  const lines = async function* () { for (let i = 0; i < 400; i += 1) yield { t: 'doc', s: 'slates', d: { _id: 's' + i, text: randomBytes(3000).toString('base64') } } }
  const archive = await collect(writeArchive(lines(), { head: {}, passphrase: 'correct horse battery staple', logN: 14 }))
  assert.ok(archive.length > 1000000)
  for (const [passphrase, status] of [['correct horse battery staple', 201], ['not the right passphrase', 422]]) {
    const headers = { 'content-type': 'application/octet-stream', 'content-length': archive.length, 'slatebox-export-passphrase': passphrase }
    assert.equal(await ask('POST', '/team-transfer/import/' + 'a'.repeat(32), headers, archive), status)
    assert.equal(await ask('GET', '/next').catch((error) => error.message), 200, `after a ${status}`)
  }
})

test('every passphrase the export takes opens its archive through the import route', async (t) => {
  const w = transferWorld()
  const app = express()
  app.use(express.json())
  mountTeamTransfer(app, w.transfer, { express })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  const local = (url) => base + new URL(url).pathname
  const exportWith = async (passphrase) => {
    const { downloadUrl } = await w.transfer.startExport(w.alice)
    return fetch(local(downloadUrl), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'passphrase=' + encodeURIComponent(passphrase) })
  }
  const importWith = async (archive, headers) => {
    const { uploadUrl } = await w.transfer.startImport(w.root)
    return fetch(local(uploadUrl), { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...headers }, body: archive })
  }
  const b64 = (text) => Buffer.from(text, 'utf8').toString('base64url')

  // White space at either end would be lost on the way back (a header loses it): refused at export.
  for (const passphrase of ['correct horse battery staple ', ' correct horse battery staple', 'correct horse\tbattery staple']) {
    const refused = await exportWith(passphrase)
    assert.equal(refused.status, 422, JSON.stringify(passphrase))
    assert.equal((await refused.json()).error.code, 'passphrase_invalid')
  }

  // A passphrase that is not ASCII travels base64url-encoded, and NFKC makes the two forms of é one.
  for (const [written, typed] of [
    ['правильная лошадь батарея', 'правильная лошадь батарея'],
    ['café au lait, deux sucres', 'café au lait, deux sucres'],
  ]) {
    const download = await exportWith(written)
    assert.equal(download.status, 200)
    const archive = Buffer.from(await download.arrayBuffer())
    assert.equal(archive.subarray(0, 7).toString('latin1'), 'SBXTEAM')
    const upload = await importWith(archive, { 'slatebox-export-passphrase-base64': b64(typed) })
    assert.equal(upload.status, 201, written)
    assert.equal((await upload.json()).report.team.name, 'Acme')
    const wrong = await importWith(archive, { 'slatebox-export-passphrase-base64': b64(typed + '!') })
    assert.equal((await wrong.json()).error.code, 'passphrase_wrong')
  }

  // A plain ASCII passphrase still works in the plain header, and the export takes the base64 header too.
  const { downloadUrl } = await w.transfer.startExport(w.alice)
  const viaHeader = await fetch(local(downloadUrl), { method: 'POST', headers: { 'slatebox-export-passphrase-base64': b64('zwölf Zeichen und mehr') } })
  assert.equal(viaHeader.status, 200)
  const sealed = Buffer.from(await viaHeader.arrayBuffer())
  assert.equal((await importWith(sealed, { 'slatebox-export-passphrase-base64': b64('zwölf Zeichen und mehr') })).status, 201)
  const ascii = Buffer.from(await (await exportWith('correct horse battery staple')).arrayBuffer())
  assert.equal((await importWith(ascii, { 'slatebox-export-passphrase': 'correct horse battery staple' })).status, 201)

  // A base64 header that is not base64url of UTF-8 is refused.
  for (const bad of ['not base64!', Buffer.from([0xff, 0xfe, 0xfd]).toString('base64url')]) {
    const refused = await importWith(sealed, { 'slatebox-export-passphrase-base64': bad })
    assert.equal(refused.status, 400)
    assert.equal((await refused.json()).error.code, 'passphrase_header_invalid')
  }
})

test('the actions: team admins export, administrators import, a token needs the scope, an agent\'s export waits for a yes', async () => {
  const w = transferWorld()
  const registry = createAppRegistry({ deps: { teamTransfer: w.transfer } })
  const person = (userId) => ({ kind: 'person', userId, tokenId: null, scopes: registry.scopes })
  const agent = (userId, scopes) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 'Agent', scopes, teamId: w.A })
  const here = { teamId: w.A }
  const exported = await registry.run(person(w.alice), 'team.export', {}, here)
  assert.equal(exported.status, 200)
  assert.equal(exported.body.team.name, 'Acme')
  await assert.rejects(registry.run(person(w.bob), 'team.export', {}, here), { status: 403, code: 'team_admin_required' })
  await assert.rejects(registry.run(agent(w.alice, ['slates:read']), 'team.export', {}), { status: 403, code: 'insufficient_scope' })
  assert.equal((await registry.run(agent(w.alice, ['team:export']), 'team.export', {})).status, 200)
  await assert.rejects(registry.run(person(w.carol), 'teamImports.start', {}), { status: 403, code: 'admin_required' })
  await assert.rejects(registry.run(agent(w.root, ['team:export']), 'teamImports.list', {}), { code: 'insufficient_scope' })
  const started = await registry.run(agent(w.root, ['team:import']), 'teamImports.start', {})
  assert.ok(started.body.uploadUrl.startsWith(APP + '/team-transfer/import/'))
  assert.deepEqual((await registry.run(person(w.root), 'teamImports.list', {})).body, { imports: [] })
  await assert.rejects(registry.run(person(w.root), 'teamImports.get', { importId: 'nope' }), { status: 404, code: 'not_found' })

  const action = registry.get('team.export')
  assert.equal(action.confirm, true)
  assert.equal(registry.get('teamImports.discard').destructive, true)
  assert.equal(registry.get('teamImports.confirm').confirm, true)
  assert.equal(registry.get('teamImports.invite').confirm, true)
  await assert.rejects(registry.run(person(w.carol), 'teamImports.invite', { importId: 'nope', email: 'a@b.test' }), { status: 403, code: 'admin_required' })
  await assert.rejects(registry.run(agent(w.root, ['team:export']), 'teamImports.invite', { importId: 'nope', email: 'a@b.test' }), { code: 'insufficient_scope' })
  await assert.rejects(registry.run(person(w.root), 'teamImports.invite', { importId: 'nope', email: 'a@b.test' }), { status: 404, code: 'not_found' })
  assert.ok(registry.scopes.includes('team:export') && registry.scopes.includes('team:import'))
})

test('a classes team stays one through an export and import: by its roster mark, or a school LMS connected to it', async () => {
  const { isClassesTeam, isClassesTeamDoc } = await import('../web/app/server/teams/classes-team.mjs')
  for (const [how, set] of [['made by the roster for a teacher', { classroom: { teacherId: 'someone' } }], ['marked when its LMS was connected', { classroom: { classes: true } }], ['an LMS still connected, from before the mark', null]]) {
    const world = seed()
    if (set) await world.db.organizations.updateOne({ _id: world.A }, { $set: set })
    else world.db.ltiPlatforms = { findOne: async (q) => (q.orgId === world.A ? { _id: 'p1' } : null) }
    const { bytes } = await exportBytes(world, world.A)
    const team = (await lines(bytes)).records.find((line) => line.s === 'team')
    assert.equal(team.d.classes, true, how)
    assert.equal(JSON.stringify(team).includes('someone'), false, `${how}: never the teacher's id on the other server`)
    const imported = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
    const { teamId } = await importerFor(world).confirm(imported.importId, {})
    assert.ok(teamId, how)
    const org = world.db.organizations.docs().find((one) => one._id === teamId)
    assert.equal(isClassesTeamDoc(org), true, how)
    assert.equal(await isClassesTeam({ organizations: world.db.organizations }, teamId), true, how)
  }
  // an ordinary team stays ordinary
  const world = seed()
  const { bytes } = await exportBytes(world, world.A)
  assert.equal((await lines(bytes)).records.find((line) => line.s === 'team').d.classes, undefined)
})

test('the report says, once, when drawings of the archive could not be kept', async () => {
  const cut = `<g id="g">${'<rect width="9" height="9"/>'.repeat(520)}</g>${'<use href="#g"/>'.repeat(520)}`
  const slate = (svgContent) => ({ options: { name: 'Z' }, nodes: [{ options: { id: 'a', text: 'Kept', svgContent } }] })
  const report = async (version, refused) => {
    const world = seed()
    const bytes = await craft([
      { t: 'doc', s: 'team', d: { _id: 'teamZ', name: 'Zed' } },
      { t: 'doc', s: 'members', d: { _id: 'z1', email: 'z@zed.test', firstName: 'Zoe', roles: ['admin'], owner: true } },
      { t: 'doc', s: 'index', d: { slates: [{ id: 'slateZ1', shareId: 'zzzz000001' }] } },
      { t: 'doc', s: 'slates', d: { _id: 'slateZ1', shareId: 'zzzz000001', userId: 'z1', orgId: 'teamZ', options: { name: 'Z' }, nodes: [] } },
      { t: 'doc', s: 'versions', d: { _id: 'vz', slateId: 'slateZ1', userId: 'z1', snapshot: JSON.stringify(slate(version)), created: '2026-11-01T00:00:00Z' } },
    ])
    const createSlate = async (row) => { await world.db.slates.insertOne({ ...row, revision: 1 }); return { created: true, ...(refused && { refused }) } }
    return (await importerFor(world, { createSlate }).importArchive(readArchive(from(bytes)), { actorUserId: world.root })).report
  }
  assert.equal((await report('<path d="M0 0h9"/>')).warnings, undefined)
  assert.deepEqual((await report(cut)).warnings, [LEFT_OUT], 'a version')
  assert.deepEqual((await report(cut, { message: 'x', notes: ['a'] })).warnings, [LEFT_OUT], 'a slate and a version: said once')
})

test('the deck a link played is the one it plays after a move, and one published here comes first', async () => {
  const world = seed()
  const NOW = Date.parse('2026-12-23T12:00:00Z')
  const deck = (_id, more) => ({ t: 'doc', s: 'presentations', d: { _id, slateShareId: 'c0c0c0c0c1', name: _id, viewpoints: [], isPublished: true, publishedFor: 'c0c0c0c0c1', ...more } })
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'team-in', name: 'Moving' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'one', shareId: 'c0c0c0c0c1' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'one', shareId: 'c0c0c0c0c1', options: { name: 'One' }, nodes: [] } },
    deck('played', { publishedAt: '2026-12-22T10:00:00.000Z', updated: 1 }),
    deck('earlier', { publishedAt: '2026-12-21T10:00:00.000Z', updated: 3 }),
    deck('unknown', { updated: 2 }),
    deck('ahead', { publishedAt: '2099-01-01T00:00:00.000Z' }),
    deck('odd', { publishedAt: 'some day' }),
  ])
  const { importId, report } = await importerFor(world, { now: () => NOW }).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const when = Object.fromEntries(world.db.presentations.docs().filter((row) => row.teamImportId === importId).map((row) => [row.name, row.publishedAt]))
  assert.deepEqual(when, { played: new Date('2026-12-22T10:00:00Z'), earlier: new Date('2026-12-21T10:00:00Z'), unknown: undefined, ahead: new Date(NOW), odd: undefined })
  assert.deepEqual(report.leftOut, [])
})

// What a visitor plays of a stored row: the parts Publish alone changes, and whether its steps' words stand over the stage.
const playedOf = (row) => { const { viewpoints, deck, style, stepWords } = asVisitorsPlay(row, row.publishedAs); return { viewpoints, deck, style, stepWords } }

test('after a move visitors see what was published, not what was changed since, and whoever presents has the change', async () => {
  const world = seed(), slateShareId = 'aaaa000001', step = (narrative, more) => ({ nodeIds: ['a'], narrative, duration: 3000, ...more })
  const photo = `2026/11/22/u_${world.alice}_${'V'.repeat(17)}.png`, was = { version: 5, steps: [{ layout: 'photo', image: { url: `${CLOUD}/${photo}` } }] }
  world.files.set(photo, Buffer.concat([PNG, Buffer.from('of the published one')]))
  const row = (_id, more) => ({ _id, slateShareId, userId: world.alice, orgId: world.A, name: _id, isPublished: true, publishedFor: slateShareId, snapshotGeneration: 'g1', viewpoints: [step('As published')], style: { id: 'ink' }, deck: was, ...more })
  const change = { viewpoints: [step('Changed since'), step('And a new one')], style: { id: 'voyage' }, deck: { version: 5, steps: [{ layout: 'plain' }, { layout: 'plain' }] } }
  const up = row('changed', { publishedAs: publishedNow('g1') })
  const rows = [
    { ...up, ...keepsForVisitors(up, Object.keys(change)), ...change },
    row('untouched', { publishedAs: publishedNow('g1') }),
    row('older', {}), // (published before its words stood over the stage)
    row('left', { publishedAs: { ...publishedNow('g0'), kept: { viewpoints: [step('Of an earlier publishing')] } } }),
    { ...row('taken down', change), isPublished: false, publishedAs: { ...publishedNow('g1'), kept: { viewpoints: [step('Not out any more')] } } },
  ]
  for (const one of rows) world.db.presentations.rows.set(one._id, one)
  const { bytes } = await exportBytes(world, world.A)
  const importer = importerFor(world), { importId, report } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  await importer.confirm(importId)
  const here = (name) => world.db.presentations.docs().find((one) => one.teamImportId === importId && one.name === name), there = (name) => rows.find((one) => one.name === name)
  const moved = here('changed'), pictures = playedOf(moved).deck.steps.map(({ image }) => image.url)
  assert.notEqual(pictures[0], `${CLOUD}/${photo}`)
  assert.deepEqual(world.files.get(pictures[0].slice(CLOUD.length + 1)), world.files.get(photo), 'the picture only the published one shows came along')
  assert.deepEqual({ ...playedOf(moved), deck: was }, playedOf(there('changed')), 'what visitors saw')
  assert.deepEqual([moved.viewpoints, moved.style, moved.deck], [change.viewpoints, change.style, change.deck], 'and what waits for Publish')
  assert.equal(changedSincePublished(moved), true, 'Present offers to publish it')
  for (const name of ['untouched', 'older', 'left']) assert.deepEqual({ ...playedOf(here(name)), deck: was }, { ...playedOf(there(name)), deck: was }, name)
  assert.deepEqual(['untouched', 'older', 'left', 'taken down'].map((name) => here(name).publishedAs?.kept), [undefined, undefined, undefined, undefined])
  assert.equal(here('taken down').publishedAs, undefined)
  // the first change here keeps for visitors what they play here
  const own = here('untouched'), kept = keepsForVisitors(own, ['viewpoints'])
  assert.deepEqual(playedOf({ ...own, ...kept, viewpoints: change.viewpoints }), playedOf(own))
  assert.deepEqual(report.leftOut.filter(({ name }) => name.startsWith('presentations.')), [])
})

test('a presentation too large for a file with both goes as two, and a change nobody published is never seen by visitors', async () => {
  const slateShareId = 'aaaa000001', long = (letter, n = 1200) => ({ nodeIds: ['a'], narrative: letter.repeat(n), duration: 3000 })
  // published: what its visitors play; changed: as it stands now
  const move = async ({ published, changed, docBytes = 2000, more = {} }) => {
    const world = seed(), up = { _id: 'big', slateShareId, userId: world.alice, orgId: world.A, name: 'Review', version: 3, isPublished: true, isPublic: true, publishedFor: slateShareId, snapshotGeneration: 'g1', viewpoints: [published], publishedAs: publishedNow('g1') }
    world.db.presentations.rows.clear()
    for (const row of [{ ...up, ...keepsForVisitors(up, ['viewpoints']), viewpoints: [changed], ...more }, { ...up, _id: 'later', name: 'Later', version: 7, isPublished: false, publishedAs: undefined, viewpoints: [] }]) world.db.presentations.rows.set(row._id, row)
    const records = [], skipped = []
    for await (const one of exporterFor(world, { ...LIMITS, docBytes }).records(world.A, { skipped })) records.push(structuredClone(one))
    const importer = importerFor(world), { importId, report } = await importer.importArchive(readArchive(from(await craft(records, { head: { createdAt: 'now', source: { instance: APP } } }))), { actorUserId: world.root })
    await importer.confirm(importId)
    const rows = world.db.presentations.docs().filter((row) => row.teamImportId === importId && row.name !== 'Later').sort((a, b) => a.version - b.version)
    for (const row of rows) if (row.isPublished) assert.equal(row.publishedAs?.words, true, 'published, and marked so')
    return { rows, seen: rows.filter((row) => row.isPublished).map((row) => playedOf(row).viewpoints), named: report.skipped.filter(({ section }) => section === 'presentations').map(({ name, reason }) => [name, reason]), told: report.warnings, skipped, owner: new Set(rows.map((row) => row.userId)).size, left: report.leftOut.filter(({ name }) => name.startsWith('presentations.')) }
  }
  const was = long('v'), now = long('n'), told = ['What was changed since in a published presentation is a presentation of its own here, which visitors don\'t see: "Review (latest changes)".']

  const fits = await move({ published: was, changed: now, docBytes: LIMITS.docBytes })
  assert.deepEqual([fits.rows.length, fits.seen, fits.rows[0].viewpoints, fits.told, fits.named], [1, [[was]], [now], undefined, []])

  const two = await move({ published: was, changed: now })
  assert.deepEqual(two.rows.map(({ name, version, isPublished, isPublic, viewpoints }) => ({ name, version, isPublished, isPublic, viewpoints })), [
    { name: 'Review', version: 3, isPublished: true, isPublic: true, viewpoints: [was] },
    { name: 'Review (latest changes)', version: 8, isPublished: false, isPublic: false, viewpoints: [now] },
  ])
  assert.deepEqual([two.seen, two.told, two.named, two.owner, two.left], [[[was]], told, [], 1, []])
  assert.deepEqual(['publishedFor', 'publishedAs', 'changesOf'].filter((key) => key in two.rows[1]), [])

  // the lines it keeps from visitors are of the version as it stands now: they go with the change, never beside what visitors play
  const heldWords = { ids: ['a'], words: { viewpoints: [{ ...now, narrative: 'The answer is B' }] } }
  const held = await move({ published: was, changed: now, more: { heldWords } })
  assert.deepEqual(held.rows.map((row) => [row.name, row.heldWords?.words.viewpoints[0].narrative]), [['Review', undefined], ['Review (latest changes)', 'The answer is B']])
  const heldBeside = await move({ published: was, changed: now, docBytes: LIMITS.docBytes, more: { heldWords } })
  assert.deepEqual([heldBeside.rows.map((row) => row.heldWords?.words.viewpoints[0].narrative), heldBeside.seen], [['The answer is B'], [[was]]])

  const changedTooLarge = await move({ published: was, changed: long('n', 3000) })
  assert.deepEqual([changedTooLarge.rows.map(({ name }) => name), changedTooLarge.seen, changedTooLarge.named, changedTooLarge.told], [['Review'], [[was]], [['Review (latest changes)', 'left_out_by_export:too_large']], undefined])
  const publishedTooLarge = await move({ published: long('v', 3000), changed: now })
  assert.deepEqual([publishedTooLarge.rows.map(({ name, isPublished }) => [name, isPublished]), publishedTooLarge.seen, publishedTooLarge.named, publishedTooLarge.told], [[['Review (latest changes)', false]], [], [['Review', 'left_out_by_export:too_large']], told])

  const never = await move({ published: was, changed: now, more: { isPublished: false } })
  assert.deepEqual([never.rows.map(({ name, isPublished, viewpoints, publishedAs }) => [name, isPublished, viewpoints, publishedAs]), never.told, never.named], [[['Review', false, [now], undefined]], undefined, []])
})

test('a file that says nothing of what visitors play brings the presentation as it is, and one that says it wrongly is read as any field is', async () => {
  const world = seed(), viewpoints = [{ nodeIds: ['a'], narrative: 'Now', duration: 3000 }]
  const deck = (_id, more) => ({ t: 'doc', s: 'presentations', d: { _id, slateShareId: 'c0c0c0c0c1', name: _id, viewpoints, isPublished: true, publishedFor: 'c0c0c0c0c1', ...more } })
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'team-in', name: 'Moving' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'one', shareId: 'c0c0c0c0c1' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'one', shareId: 'c0c0c0c0c1', options: { name: 'One' }, nodes: [] } },
    deck('earlier file'),
    deck('odd', { publishedAs: 'kept' }),
    deck('no steps', { publishedAs: { words: true, kept: { viewpoints: 'none', name: 'x' } } }),
    deck('more than it may', { publishedAs: { generation: 'g', words: 1, other: 1, kept: { viewpoints: [{ nodeIds: ['a'], narrative: 'Before' }], userId: 'someone', publishedFor: 'elsewhere', slateJSON: '{}' } } }),
  ])
  const { importId } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const as = Object.fromEntries(world.db.presentations.docs().filter((row) => row.teamImportId === importId).map((row) => [row.name, row.publishedAs]))
  assert.deepEqual(as, {
    'earlier file': undefined, odd: undefined, 'no steps': { generation: null, words: true },
    'more than it may': { generation: null, words: false, kept: { viewpoints: [{ nodeIds: ['a'], narrative: 'Before' }] } },
  })
})

test('an archive that says more than it may: the slate, its version, its library draft, comment and deck take only the listed fields, counted', async () => {
  const world = seed()
  const odd = { userNameOverride: 'Slatebox', madeByAgent: 'Claude', name: 'One', up: { shareId: 'someoneelse' }, learn: { itemId: 'course', compiled: true } }
  const from1 = { format: 'Visio', fileName: 'audited.vsdx', sha256: 'a'.repeat(64), sourceUrl: 'https://x.example/a' }
  const slate = { options: odd, nodes: [{ options: { id: 'a', text: 'A' } }, 'words'], libraryRef: { itemId: 'i' }, importedFrom: from1 }
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'team-in', name: 'Moving' } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'one', shareId: 'c0c0c0c0c1' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'one', shareId: 'c0c0c0c0c1', ...slate } },
    { t: 'doc', s: 'versions', d: { _id: 'v1', slateId: 'one', snapshot: JSON.stringify({ _id: 'one', ...slate }) } },
    { t: 'doc', s: 'comments', d: { _id: 'c1', slateId: 'one', text: 'Hi', fromAgent: true, approvedBy: 'someone' } },
    { t: 'doc', s: 'presentations', d: { _id: 'p1', slateShareId: 'c0c0c0c0c1', name: 'Talk', viewpoints: [], publishedFor: 'c0c0c0c0c1', sourceOwnerId: 'someone', learn: { itemId: 'course' } } },
    { t: 'doc', s: 'library', d: { _id: 'l1', kind: 'presentation', title: 'Item', content: { kind: 'presentation', slate, deck: { name: 'Talk', viewpoints: [], sourceOwnerId: 'someone', learn: {} }, readOnly: true } } },
  ])
  const { importId, report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  const mine = (name) => world.db[name].docs().find((row) => row.teamImportId === importId)
  const taken = [mine('slates'), JSON.parse(mine('snapshots').snapshot), mine('libraryItems').draft.slate]
  for (const made of taken) {
    for (const name of ['userNameOverride', 'madeByAgent', 'up']) assert.equal(name in made.options, false, name)
    assert.deepEqual(made.options.learn, { compiled: true })
    assert.equal('libraryRef' in made, false)
    assert.deepEqual(made.nodes.map((node) => node.options.id), ['a'])
    assert.deepEqual(made.importedFrom, { ...from1, fromArchive: true })
  }
  assert.deepEqual(['approvedBy' in mine('comments'), mine('comments').text], [false, 'Hi'])
  assert.deepEqual([mine('presentations').publishedFor, 'sourceOwnerId' in mine('presentations'), 'learn' in mine('presentations')], [mine('slates').shareId, false, false])
  assert.deepEqual(mine('libraryItems').draft.deck, { name: 'Talk', viewpoints: [] })
  assert.equal('readOnly' in mine('libraryItems').draft, false)
  assert.deepEqual(Object.fromEntries(report.leftOut.map(({ name, count }) => [name, count])), {
    'options.userNameOverride': 3, 'options.madeByAgent': 3, 'slates.libraryRef': 3, 'slates.nodes': 3, 'presentations.learn': 2, 'comments.approvedBy': 1, 'library.readOnly': 1,
  })
  assert.deepEqual(world.db.imports.docs().find((row) => row._id === importId).report.leftOut, report.leftOut)
})

test('a note that waits for an answer stays hidden from a reader after an import; every other rule is off', async () => {
  const { catalogPreset } = await import('slateboxjs/catalog')
  const { catalogSamples } = await import('slateboxjs/workshops/samples')
  const { validateWorkshop } = await import('slateboxjs/workshops/model')
  const { slateForReader } = await import('../web/app/server/common/slate-for-reader.mjs')
  const board = structuredClone(catalogPreset('predict', undefined, catalogSamples))
  const reveal = { id: 'rule-9', kind: 'reveal', after: 'answer', notes: ['truth'], on: true, severity: 'warn', set: { by: 'Ana', at: '2026-12-01T00:00:00.000Z', via: 'chat' } }
  board.behaviour = { version: 1, rev: 1, ...board.behaviour, rules: [...(board.behaviour?.rules ?? []).filter((rule) => rule.kind !== 'reveal'), reveal] }
  const slate = {
    _id: 's', shareId: 's', options: { name: 'Predict' }, nodes: [{ options: { id: 'truth', text: 'It was 42' } }, { options: { id: 'open', text: 'Guess' } }],
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: validateWorkshop(board) } },
  }
  const seen = (value) => slateForReader(value).nodes.map((node) => node.options.id)
  assert.deepEqual(seen(slate), ['open'])
  const others = board.behaviour.rules.length - 1
  assert.ok(others > 0)
  assert.equal(switchRulesOff(slate, validateWorkshop), others)
  assert.deepEqual(seen(slate), ['open'])
  assert.deepEqual(slate.creative.model.workshop.behaviour.rules.filter((rule) => rule.on).map((rule) => rule.kind), ['reveal'])
})

test('an anchor locked on a line keeps its place after an import: a reader does not answer with it, a copy does not lose it', async () => {
  const { catalogPreset } = await import('slateboxjs/catalog')
  const { catalogSamples } = await import('slateboxjs/workshops/samples')
  const { axisAnswerCards, validateWorkshop } = await import('slateboxjs/workshops/model')
  await import('slateboxjs/boards/axis')
  const { contentForCopy } = await import('../web/app/server/common/copy-for-reader.mjs')
  const board = structuredClone(catalogPreset('timeline', undefined, catalogSamples))
  const [anchor] = board.cards
  Object.assign(anchor, { at: board.axis.min, laneId: 'line' })
  board.behaviour.rules.push({ id: 'rule-9', kind: 'locked', cards: [anchor.id], on: true, severity: 'refuse', set: { by: 'Ana', at: '2026-12-01T00:00:00.000Z', via: 'chat' } })
  const held = { workshop: validateWorkshop(board) }
  assert.equal(switchRulesOff(held, validateWorkshop), board.behaviour.rules.length - 1)
  const after = validateWorkshop(held.workshop)
  assert.ok(!axisAnswerCards(after).includes(anchor.id))
  assert.equal(contentForCopy({ kind: 'component', workshop: after }).workshop.cards.find((card) => card.id === anchor.id).at, board.axis.min)
})

// ---- the lines a published talk keeps from its visitors -------------------------------------

// Alice's talk while a board hides note n2: a visitor's row, and what only the server reads beside it (methods/hidden-decks.mjs).
const HIDDEN = 'Quokka sales tripled'
function heldTalk(world) {
  const own = `2026/11/01/u_${world.alice}_${id17('f', 3)}.png`
  world.files.set(own, Buffer.concat([PNG, Buffer.from('held')]))
  const steps = (said) => [{ nodeIds: ['n1'], narrative: 'Your turn' }, { nodeIds: ['n2'], narrative: said }]
  const layout = (said, more) => ({ nodes: [{ nodeId: 'n1', description: 'Ship it' }, { nodeId: 'n2', description: said, ...more }] })
  Object.assign(world.db.presentations.rows.get('pr1'), {
    viewpoints: steps(''), presentationData: layout(''),
    heldWords: { ids: ['n2'], words: { viewpoints: steps(HIDDEN), presentationData: layout(HIDDEN, { image: `${CLOUD}/${own}` }) } },
    beforeStyle: { id: 'look-1', style: null, direction: null, viewpoints: steps(HIDDEN), steps: steps(HIDDEN) },
  })
  return { steps, layout, own }
}

test('what a published talk keeps from its visitors travels in a section of its own, never in the talk', async () => {
  const world = seed()
  const { own } = heldTalk(world)
  const { records } = await lines((await exportBytes(world, world.A)).bytes)
  const of = (section) => records.filter((record) => record.t === 'doc' && record.s === section).map((record) => record.d)
  assert.equal(JSON.stringify(of('presentations')).includes(HIDDEN), false, 'the talk itself is what a visitor reads')
  for (const field of ['heldWords', 'beforeStyle']) assert.equal(field in of('presentations')[0], false, field)
  assert.equal(of('heldWords').length, 1)
  assert.deepEqual(Object.keys(of('heldWords')[0]), ['presentationId', 'heldWords', 'beforeStyle'])
  assert.equal(of('heldWords')[0].presentationId, 'pr1')
  const order = [...new Set(records.filter((record) => record.t === 'doc').map((record) => record.s))]
  assert.equal(order[order.indexOf('presentations') + 1], 'heldWords')
  assert.ok(records.some((record) => record.t === 'file' && record.d.url === `${CLOUD}/${own}`), 'a picture only those lines have comes too')
})

test('only a file with such lines is one an older server refuses; another team\'s are not counted', async () => {
  const versionOf = async (change) => {
    const w = transferWorld()
    change(w)
    const { downloadUrl } = await w.transfer.startExport(w.alice)
    const { stream } = await w.transfer.openExport(downloadUrl.split('/').at(-1), 'a long passphrase')
    return (await lines(await collect(stream), { passphrase: 'a long passphrase' })).records[0].version
  }
  assert.equal(await versionOf(() => {}), 2)
  assert.equal(await versionOf(heldTalk), 5)
  assert.equal(await versionOf((w) => { heldTalk(w); delete w.db.presentations.rows.get('pr1').heldWords }), 5, 'the look before a style alone')
  assert.equal(await versionOf((w) => { heldTalk(w); w.db.presentations.rows.get('pr1').slateShareId = 'bbbb000001' }), 2)
})

test('a talk that moved keeps the lines from its visitors and has every word for its owner', async () => {
  const world = seed()
  const { steps, own } = heldTalk(world)
  const { bytes } = await exportBytes(world, world.A)
  const importer = importerFor(world)
  const { importId, report } = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.sections.heldWords, { created: 1, skipped: 0 })
  assert.equal(JSON.stringify(report).includes(HIDDEN), false, 'the report names no line')
  await importer.confirm(importId, {})
  const row = world.db.presentations.docs().find((one) => one.teamImportId === importId)
  assert.equal(row.isPublished, true)
  const { heldWords, beforeStyle, ...shown } = row
  assert.equal(JSON.stringify(shown).includes(HIDDEN), false)
  assert.deepEqual(heldWords.ids, ['n2'])
  const whole = storedDeck(shown, heldWords)
  assert.deepEqual(whole.viewpoints, steps(HIDDEN))
  const { description, image } = whole.presentationData.nodes[1]
  assert.equal(description, HIDDEN)
  assert.ok(image.startsWith(CLOUD) && !image.includes(own), 'its picture is the one stored here')
  assert.deepEqual(beforeStyle, { id: 'look-1', style: null, direction: null, viewpoints: steps(HIDDEN), steps: steps(HIDDEN) })
})

test('a file\'s held lines are taken only for a talk of the file, once, and only as fields of a talk', async () => {
  const world = seed()
  const talk = (id) => ({ t: 'doc', s: 'presentations', d: { _id: id, slateShareId: 'zzzz000001', name: 'Talk', isPublished: true } })
  const held = (presentationId, heldWords, more = {}) => ({ t: 'doc', s: 'heldWords', d: { presentationId, ...(heldWords && { heldWords }), ...more } })
  const fine = { ids: ['n2'], words: { name: HIDDEN } }
  const bytes = await craft([
    { t: 'doc', s: 'team', d: { _id: 'teamZ', name: 'Zed' } },
    { t: 'doc', s: 'members', d: { _id: 'z1', email: 'z@zed.test', firstName: 'Zoe', roles: ['admin'], owner: true } },
    { t: 'doc', s: 'index', d: { slates: [{ id: 'slateZ1', shareId: 'zzzz000001' }] } },
    { t: 'doc', s: 'slates', d: { _id: 'slateZ1', shareId: 'zzzz000001', userId: 'z1', options: { name: 'Z' }, nodes: [] } },
    ...['t1', 't2', 't3', 't4', 't5', 't6'].map(talk),
    held('t1', { ids: ['n2'], words: { ...fine.words, isPublished: true, isPublic: true, userId: 'x', orgId: 'x', heldWords: fine, svg: '<svg/>', slateShareId: 'other' }, more: 1 }, { isPublic: true }),
    held('t1', { ids: ['n2'], words: { name: 'again' } }),
    held('pr1', fine), // a talk of this server, not of the file
    held('t2', { ids: [{ other: 1 }], words: { name: 'x' } }),
    held('t3', { ids: [], words: { name: 'x' } }),
    held('t4', { ids: ['n2'], words: { isPublished: true } }),
    held('t5', null, { beforeStyle: { id: ['look-1'], steps: [] } }),
    held('t6', null),
  ])
  const { importId, report } = await importerFor(world).importArchive(readArchive(from(bytes)), { actorUserId: world.root })
  assert.deepEqual(report.skipped.filter((row) => row.section === 'heldWords').map(({ id, reason }) => [id, reason]),
    [['t1', 'duplicate'], ['pr1', 'presentation_missing'], ['t2', 'invalid'], ['t3', 'invalid'], ['t4', 'invalid'], ['t5', 'invalid'], ['t6', 'invalid']])
  const rows = world.db.presentations.docs().filter((row) => row.teamImportId === importId)
  assert.equal(rows.length, 6)
  assert.deepEqual(rows.filter((row) => 'heldWords' in row || 'beforeStyle' in row).map((row) => row.heldWords), [fine])
  for (const row of rows) assert.deepEqual([row.isPublished, row.isPublic, row.orgId === 'x'], [false, false, false])
  assert.equal('heldWords' in world.db.presentations.rows.get('pr1'), false)
})
