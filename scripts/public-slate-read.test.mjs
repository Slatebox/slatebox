// A public slate with no general link row is read by everyone but its owner (methods/slate-role.mjs), and the Share
// window shows what the server gives: every open row of the slate it manages (sharing/access-publication.mjs), chosen by
// the window's own rule (imports/api/common/shared-link.mjs). An import and both handovers keep a slate's link rows under
// its owner (team-export/import-core.mjs links(), sharing/hand-over-links.mjs). For each way a public slate comes to be:
// what the owner is shown, and what a signed-in stranger, a guest account and someone signed out are given.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createRequire } from 'node:module'
import { memoryDb } from './team-export-store.mjs'
import { readArchive, writeArchive } from '../web/app/server/team-export/archive.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter } from '../web/app/server/team-export/import-core.mjs'
import { classifyUpload } from '../web/app/server/common/upload-kinds.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { canEditNativeSlate, saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { relayAccess } from '../web/app/server/common/relay-access.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { SLATE_ADMIN, deckAuthorRole, resolveSlateRole, slateVisibility } from '../web/app/server/methods/slate-role.mjs'
import { configureGeneralLink, sharingVisibility } from '../web/app/server/methods/general-slate-link.mjs'
import { slateAccessSelector } from '../web/app/server/sharing/access-publication.mjs'
import { handOverLinks } from '../web/app/server/sharing/hand-over-links.mjs'
import { sharedLink, shownVisibility } from '../web/app/imports/api/common/shared-link.mjs'
import { createTrash } from '../web/app/server/trash/core.mjs'
import { openDatabase, mongoUnavailable } from './rooms-mongo.mjs'
import { matches, memoryCollection } from './sharing-test-stores.mjs'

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

function exporterFor(world) {
  return createTeamExporter({ db: world.db, cloudUrl: CLOUD, readFile: async (key) => world.files.get(key) ?? null })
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
    writeArchive(exporterFor(world).records(orgId, { skipped }), { head: { createdAt: 'now', source: { instance: APP, team: 'x' } }, ...options })
  )
  return { bytes, skipped }
}

async function* from(bytes, size = 4096) {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size)
}

const STRANGER = { _id: 'stranger' }, VISITOR = { _id: 'visitor', isAnonymous: true }
// The window: the rows the publication sends its owner (who manages the slate), its rule for which row is the link, and
// "can view" on a panel the link is not of (SlateSharing.jsx panelPermission).
const shown = (slate, rows, me) => {
  const sent = rows.filter((row) => matches(row, slateAccessSelector({ userId: me, managedSlateId: slate._id })))
  const visibility = shownVisibility(slate)
  const { link, permission } = sharedLink({ rows: sent, slateId: slate._id, visibility })
  return `${visibility}, ${link?.type === visibility ? permission : 'READ'}`
}
const opened = async (slate, rows, user, key = slate.shareId) => (await openSlateRole({
  findSlate: async (q) => ((q._id ? q._id === slate._id : q.$or.some((o) => o.shareId === slate.shareId)) ? slate : null),
  findGrant: async (q) => rows.find((r) => r.accessKey === q.accessKey) ?? null,
  listGrants: async (q) => rows.filter((r) => matches(r, q)),
}, key, user))?.accessLevel ?? 'closed'
const given = async (slate, rows, key) => [await opened(slate, rows, STRANGER, key), await opened(slate, rows, VISITOR, key), await opened(slate, rows, null, key)]

test('a public slate with no link row is read by everyone but its owner', async () => {
  const old = { _id: 'old', shareId: 'sold', userId: 'own', options: { isPublic: true } }
  assert.equal(shown(old, [], 'own'), 'public, READ', 'the window says can view')
  assert.deepEqual(await given(old, []), ['READ', 'READ', 'READ'])
  assert.equal(resolveSlateRole(old, { _id: 'own' }, false, [], undefined, null), 'EDIT', 'its owner edits')
  // a row of another kind does not count; rows that disagree read
  const unlisted = [{ _id: 'old', slateId: 'old', userId: null, owningUserId: 'own', type: 'unlisted', accessKey: 'q', slateAccessPermissionId: 'EDIT' }]
  assert.equal(shown(old, unlisted, 'own'), 'public, READ')
  assert.deepEqual(await given(old, unlisted), ['READ', 'READ', 'READ'])
  const disagree = ['EDIT', 'READ'].map((p, i) => ({ _id: 'r' + i, slateId: 'old', userId: null, owningUserId: 'own', type: 'public', accessKey: 'q' + i, slateAccessPermissionId: p }))
  assert.deepEqual(await given(old, disagree), ['READ', 'READ', 'READ'])
  // no visibility flags at all: private
  assert.deepEqual(await given({ _id: 'old', shareId: 'sold', userId: 'own', options: {} }, []), ['closed', 'closed', 'closed'])
  // a published deck whose author is not the owner keeps its link up, as before (methods/published-deck.mjs)
  assert.equal(deckAuthorRole(old, { _id: 'author' }, false, []), 'EDIT')
  assert.equal(deckAuthorRole(old, { _id: 'author' }, false, [{ slateId: 'old', type: 'public', userId: null, slateAccessPermissionId: 'READ' }]), 'READ')
})

test('the Share window, the slate menu and the chat card: the link they make gives what the window shows', async () => {
  for (const [role, expect] of [['READ', ['READ', 'READ', 'READ']], ['COMMENT', ['COMMENT', 'COMMENT', 'READ']], ['EDIT', ['EDIT', 'EDIT', 'READ']]]) {
    const boards = memoryCollection([{ _id: 'w', shareId: 'sw', userId: 'own', options: { isPrivate: true } }]), grants = memoryCollection([])
    const board = await boards.findOne({ _id: 'w' })
    await configureGeneralLink({ board, boards, grants, owner: { _id: 'w', userId: 'own' } }, { type: 'public', permission: role, generateKey: () => 'kk' })
    const slate = await boards.findOne({ _id: 'w' }), rows = await grants.find({}).toArray()
    assert.equal(shown(slate, rows, 'own'), 'public, ' + role, role)
    assert.deepEqual(await given(slate, rows), expect, role)
  }
})

test('whatever a slate\'s flags said before, what its owner picks is what everyone is given and what the window shows', async () => {
  const flags = [true, false, undefined]
  for (const isPublic of flags) for (const isUnlisted of flags) for (const isPrivate of flags) for (const type of ['private', 'unlisted', 'public']) {
    const options = JSON.parse(JSON.stringify({ isPublic, isUnlisted, isPrivate }))
    const boards = memoryCollection([{ _id: 'w', shareId: 'sw', userId: 'own', options }]), grants = memoryCollection([])
    const store = { board: await boards.findOne({ _id: 'w' }), boards, grants, owner: { _id: 'w', userId: 'own' } }
    const was = JSON.stringify([options, type])
    assert.equal(sharingVisibility(store.board), slateVisibility(store.board), was)
    await configureGeneralLink(store, { type, permission: 'COMMENT', generateKey: () => 'kk' })
    const slate = await boards.findOne({ _id: 'w' }), rows = await grants.find({}).toArray()
    assert.deepEqual(slate.options, { isPublic: type === 'public', isUnlisted: type === 'unlisted', isPrivate: type === 'private' }, was)
    assert.equal(slateVisibility(slate), type, was)
    assert.equal(shown(slate, rows, 'own'), type === 'private' ? 'private, READ' : `${type}, COMMENT`, was)
    assert.equal(rows.length, type === 'private' ? 0 : 1, was)
  }
})

test('the publication sends the rows of the one slate its person manages, and no other slate\'s', () => {
  const rows = [
    { _id: 'a', slateId: 's1', userId: null, owningUserId: 'left', type: 'public', endedAt: null },
    { _id: 'b', slateId: 's1', userId: 'pat', owningUserId: 'left', type: 'private', endedAt: null },
    { _id: 'c', slateId: 's2', userId: null, owningUserId: 'left', type: 'public', endedAt: null },
    { _id: 'd', slateId: 's1', userId: null, owningUserId: 'left', type: 'public', endedAt: new Date(1) },
    { _id: 'e', slateId: 's3', userId: 'me', owningUserId: 'x', type: 'private', endedAt: null },
    { _id: 'f', slateId: 's4', userId: null, owningUserId: 'me', type: 'public', endedAt: null },
  ]
  const sent = (opts) => rows.filter((row) => matches(row, slateAccessSelector(opts))).map((row) => row._id)
  assert.deepEqual(sent({ userId: 'me' }), ['e', 'f'], 'own rows only, as before')
  assert.deepEqual(sent({ userId: 'me', managedSlateId: 's1' }), ['a', 'b', 'e', 'f'], 'and every open row of the slate managed')
  // never a former named row (the test store has no $nin: the selector's own words)
  assert.deepEqual(slateAccessSelector({ userId: 'me', former: ['e'], managedSlateId: 's1' }), { $or: [{ userId: 'me', _id: { $nin: ['e'] } }, { owningUserId: 'me' }, { slateId: 's1' }], endedAt: null })
})

test('a team import keeps each slate\'s link rows under its owner, with what they gave', async () => {
  const cases = [
    ['no row', (w) => w.db.slateAccess.rows.clear(), 'public, READ', ['READ', 'READ', 'READ']],
    ['a READ row', (w) => { w.db.slateAccess.rows.clear(); w.db.slateAccess.rows.set('g', { _id: 'g', slateId: 'slateA1', userId: null, type: 'public', accessKey: 'z', slateAccessPermissionId: 'READ' }) }, 'public, READ', ['READ', 'READ', 'READ']],
    ['a role unknown here', (w) => { w.db.slateAccess.rows.clear(); w.db.slateAccess.rows.set('g', { _id: 'g', slateId: 'slateA1', userId: null, type: 'public', accessKey: 'z', slateAccessPermissionId: 'VIEW' }) }, 'public, READ', ['READ', 'READ', 'READ']],
    ['an EDIT row', (w) => { w.db.slateAccess.rows.clear(); w.db.slateAccess.rows.set('g', { _id: 'g', slateId: 'slateA1', userId: null, type: 'public', accessKey: 'z', slateAccessPermissionId: 'EDIT' }) }, 'public, EDIT', ['EDIT', 'EDIT', 'READ']],
  ]
  for (const [label, prepare, window, visitors] of cases) {
    const world = seed(); prepare(world)
    const { bytes } = await exportBytes(world, world.A), importer = importerFor(world)
    const first = await importer.importArchive(readArchive(from(bytes)), { actorUserId: world.root }); await importer.confirm(first.importId, {})
    const slate = world.db.slates.docs().find((s) => s.teamImportId === first.importId && s.options.name === 'Roadmap')
    const rows = world.db.slateAccess.docs().filter((r) => r.slateId === slate._id)
    assert.equal(shown(slate, rows, slate.userId), window, label)
    assert.deepEqual(await given(slate, rows), visitors, label)
    for (const row of rows) assert.deepEqual([row.owningUserId, row.orgId], [slate.userId, slate.orgId], `${label}: the row is the slate owner's, in its team`)
  }
})

test('a slate handed to a new owner: its rows follow it, and old rows left under the former owner still show', async () => {
  for (const [vis, key] of [['public', undefined], ['unlisted', 'q']]) {
    const slate = { _id: 'h', shareId: 'sh', userId: 'new', formerOwnerId: 'left', orgId: 'org', options: { [vis === 'public' ? 'isPublic' : 'isUnlisted']: true } }
    const rows = [{ _id: 'h', slateId: 'h', userId: null, owningUserId: 'left', type: vis, accessKey: 'q', slateAccessPermissionId: 'EDIT' }]
    assert.equal(shown(slate, rows, 'new'), vis + ', EDIT', `${vis}: a row a handover left under the former owner`)
    assert.deepEqual(await given(slate, rows, key), vis === 'public' ? ['EDIT', 'EDIT', 'READ'] : ['EDIT', 'EDIT', 'EDIT'])
  }
  // the handover itself moves the rows of the slates it moved, and nothing else
  const slates = memoryCollection([
    { _id: 's1', orgId: 'org', userId: 'boss', formerOwnerId: 'left' },
    { _id: 's2', orgId: 'org', userId: 'left' },
    { _id: 's3', orgId: 'other', userId: 'boss', formerOwnerId: 'left' },
  ])
  const slateAccess = memoryCollection([
    { _id: 'a', slateId: 's1', userId: null, owningUserId: 'left', type: 'public' },
    { _id: 'b', slateId: 's1', userId: 'pat', owningUserId: 'left', type: 'private' },
    { _id: 'c', slateId: 's2', userId: null, owningUserId: 'left', type: 'public' },
    { _id: 'd', slateId: 's3', userId: null, owningUserId: 'left', type: 'public' },
    { _id: 'e', slateId: 's9', userId: 'left', owningUserId: 'x', type: 'private' },
  ])
  assert.equal(await handOverLinks({ slates, slateAccess }, { orgId: 'org', from: 'left', to: 'boss' }), 2)
  assert.deepEqual((await slateAccess.find({}).toArray()).map((r) => [r._id, r.owningUserId, r.userId ?? null]),
    [['a', 'boss', null], ['b', 'boss', 'pat'], ['c', 'left', null], ['d', 'left', null], ['e', 'x', 'left']])
})

test('restored from the trash: still read by everyone but its owner', async () => {
  const slates = memoryCollection([{ _id: 'old', shareId: 'sold', userId: 'own', options: { isPublic: true } }])
  const bin = createTrash({ slates, trash: memoryCollection(), withTransaction: async (fn) => fn(), projectRoleOf: async () => null, projectExists: async () => true, ownedProjectIds: async () => [], onTrashed: async () => {}, onRestored: async () => {}, onPurge: async () => {}, now: () => Date.now() })
  await bin.put(await slates.findOne({ _id: 'old' }), { by: 'own' }); await bin.restore({ kind: 'person', userId: 'own' }, 'sold')
  const slate = await slates.findOne({ _id: 'old' })
  assert.equal(shown(slate, [], 'own'), 'public, READ')
  assert.deepEqual(await given(slate, []), ['READ', 'READ', 'READ'])
})

test('on a real database: nobody but the owner saves on a public slate with no link row', async (t) => {
  if (mongoUnavailable()) return t.skip('no MongoDB here')
  const { db, close } = await openDatabase('slatebox_public_read_')
  try {
    const slates = db.collection('slates'), access = db.collection('access')
    const deps = { slates, saveCore: createSlateSaveCore({ slates, events: db.collection('events') }), access, guestViews: db.collection('guests'), now: Date.now(), rememberInvitedEdit: async () => {}, denied: () => Error('save-denied'), slateAdmin: async () => false }
    const sent = (text, options) => ({ slate: { shareId: 'first', nodes: [{ options: { id: 'n', text, xPos: 0, yPos: 0 }, relationships: { associations: [] } }], options: { id: 'first', name: 'x', ...options } } })
    await saveNativeSlate(deps, { _id: 'own' }, sent('mine', { isPublic: true, isPrivate: false }))
    await slates.updateOne({ _id: 'first' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
    const slate = await slates.findOne({ _id: 'first' })
    assert.deepEqual(await given(slate, await access.find({}).toArray()), ['READ', 'READ', 'READ'])
    for (const who of [STRANGER, VISITOR]) await assert.rejects(saveNativeSlate(deps, who, sent('changed by ' + who._id, {})), /save-denied/, who._id)
    assert.equal((await slates.findOne({ _id: 'first' })).nodes[0].options.text, 'mine')
  } finally { await close() }
})

test('a public slate with no link row, rows read from a store: each person at the canvas, the save and a signed-in relay session', async () => {
  const slate = { _id: 'np', shareId: 'snp', userId: 'own', orgId: 'team', projectId: 'drive', options: { isPublic: true } }
  const named = (userId, role, more = {}) => ({ _id: 'n-' + userId, slateId: 'np', type: 'private', userId, owningUserId: 'own', orgId: 'team', accessKey: 'k-' + userId, slateAccessPermissionId: role, ...more })
  const access = memoryCollection([
    named('ed', 'EDIT'), named('com', 'COMMENT'), named('view', 'READ'), named('nobody', 'NONE'),
    named('ended', 'EDIT', { endedAt: new Date(1) }), named('gone', 'EDIT'), named('pm', 'READ'),
    // a name of another slate never counts here
    { _id: 'x', slateId: 'other', type: 'private', userId: 'stranger', accessKey: 'k-x', slateAccessPermissionId: 'EDIT' },
  ])
  const inTeam = (_id, more = {}) => ({ _id, orgId: 'team', ...more })
  const people = {
    ed: inTeam('ed'), com: inTeam('com'), view: inTeam('view'), nobody: inTeam('nobody'), ended: inTeam('ended'),
    gone: { _id: 'gone', orgId: 'elsewhere' }, guest: inTeam('guest', { isAnonymous: true }), stranger: { _id: 'stranger', orgId: 'elsewhere' },
    pm: inTeam('pm'), admin: inTeam('admin'),
  }
  const stores = {
    findSlate: async (q) => ((q._id ? q._id === slate._id : q.$or.some((o) => o.shareId === slate.shareId)) ? slate : null),
    findGrant: async (q) => access.findOne(q),
    listGrants: (q) => access.find(q).toArray(),
    slateAdmin: async (user, board) => (user?._id === 'admin' ? { [SLATE_ADMIN]: true, slateId: board._id } : false),
    projectRoleOf: async (_slate, user) => (user?._id === 'pm' ? 'editor' : null),
    access, guestViews: memoryCollection([]),
  }
  const at = async (who, key = slate.shareId) => {
    const user = people[who]
    const opened = await openSlateRole(stores, key, user)
    return [opened?.accessLevel ?? 'closed', await canEditNativeSlate(stores, user, slate, undefined, key),
      (await relayAccess(stores, { user, shareId: slate.shareId, routeKey: key })).role ?? 'closed']
  }
  const expected = {
    ed: ['EDIT', true, 'write'], com: ['COMMENT', false, 'read'], view: ['READ', false, 'read'], nobody: ['READ', false, 'read'],
    ended: ['READ', false, 'read'], gone: ['READ', false, 'read'], guest: ['READ', false, 'read'], stranger: ['READ', false, 'read'],
    pm: ['EDIT', true, 'write'], admin: ['EDIT', true, 'write'],
  }
  for (const [who, want] of Object.entries(expected)) assert.deepEqual(await at(who), want, who)
  // someone else's name in the address opens nothing, for a stranger and for its own holder
  assert.deepEqual(await at('stranger', 'k-ed'), ['closed', false, 'closed'])
  assert.deepEqual(await at('ed', 'k-ed'), ['closed', false, 'closed'])
  // with a general link row, as before: the named editor reads a view link
  await access.insertOne({ _id: 'np', slateId: 'np', type: 'public', userId: null, owningUserId: 'own', accessKey: 'view', slateAccessPermissionId: 'READ' })
  assert.deepEqual(await at('ed'), ['READ', false, 'read'])
  // a deck's author keeps the old answer: with only their name (no public row) they keep the link up
  assert.equal(deckAuthorRole(slate, { _id: 'ed' }, false, [named('ed', 'READ')]), 'EDIT')
})
