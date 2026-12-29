// Moving a team between two Slatebox servers by its own owner (web/app/server/team-export,
// transfer.mjs startMove / receiveMove / confirmMove): a self-hosted server and Slatebox Cloud
// are two separate databases here, so the archive really crosses from one to the other.
// - the format round trip: what leaves the self-hosted server arrives on Cloud with identical
//   slate content (the exporter's content hashes), its files, brand kit logo, presentation
//   pictures and library items (sent to the receiving server's review queue on confirm), and
//   back the other way;
// - who may move (a team owner, or someone in no team yet), and only their own move;
// - a move into no team makes the mover its owner; into the mover's team it merges, and people
//   already there take their own seats; the team's brand kit wins;
// - the same archive twice is one move; a move holds at most MOVE_LIMITS;
// - nobody is invited unless the mover asks (then or later), nobody gets a sign-in without that
//   email, and someone who already has an account here joins only by accepting, signed in;
// - no review by this server's staff: at most MOVES_PER_DAY moves a person a day, each step in the
//   administrators' audit, and moves listed with the imports with who moved them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { createRequire } from 'node:module'
import express from 'express'
import { memoryDb } from './team-export-store.mjs'
import { readArchive, writeArchive } from '../web/app/server/team-export/archive.mjs'
import { LIMITS, contentHash } from '../web/app/server/team-export/format.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter } from '../web/app/server/team-export/import-core.mjs'
import { createTeamTransfer, createTicketStore, MOVE_LIMITS, MOVES_PER_DAY } from '../web/app/server/team-export/transfer.mjs'
import { createPlaceholderInvite, hashJoinToken } from '../web/app/server/team-export/invite.mjs'
import { mountTeamTransfer } from '../web/app/server/team-export/routes.mjs'
import { classifyUpload } from '../web/app/server/common/upload-kinds.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { openAnswerFor, libraryContentForReader } from '../web/app/imports/api/common/makers-words.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
appRequire('slateboxjs/workshops/behaviour')
appRequire('slateboxjs/workshops/rules')
const { catalogPreset } = appRequire('slateboxjs/catalog')
const { validateWorkshop } = appRequire('slateboxjs/workshops/model')

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('picture bytes '.repeat(50))])
const LOGO = Buffer.concat([PNG, Buffer.from('logo')])
const DECK = Buffer.concat([PNG, Buffer.from('deck picture')])
const CLAIMS = ['admin', 'canViewUsers', 'canEditUsers', 'canAddUsers']
const id17 = (tag, n) => (tag + String(n).padStart(17, '0')).slice(-17).replace(/^./, tag[0])
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

// One Slatebox server: its database, its files, its address and its own signing key.
function server(name, origin, files) {
  const db = memoryDb()
  const store = new Map()
  for (const [key, bytes] of Object.entries(files || {})) store.set(key, bytes)
  const pair = generateKeyPairSync('ed25519')
  let n = 0
  let share = 0
  const tag = name[0].toUpperCase()
  const importer = (overrides = {}) =>
    createTeamImporter({
      db,
      home: () => origin,
      newId: () => tag + String(++n).padStart(16, '0'),
      newShareId: async () => name[0] + String(++share).padStart(9, '0'),
      newAccessKey: async () => 'k' + String(++share).padStart(9, '0'),
      createSlate: (row) => db.slates.insertOne({ ...row, revision: 1 }),
      classifyFile: (bytes, ext) => classifyUpload(bytes, 'file.' + ext),
      async storeFile({ body, ext, ownerUserId }) {
        const key = `2026/11/24/u_${ownerUserId}_${tag + String(++n).padStart(16, '0')}.${ext}`
        store.set(key, body)
        return { url: `${origin}/files/${key}`, key }
      },
      deleteFile: async (key) => store.delete(key),
      validateBoard: validateWorkshop,
      teamClaims: CLAIMS,
      aiProviders: ['openai-compatible', 'deepinfra'],
      joining: async (userId, orgId) => { joined.push({ userId, orgId, names: await db.slateAccess.countDocuments({ userId }) }) },
      ...overrides,
    })
  const exporter = createTeamExporter({ classCopyMark: async () => ({}), db, cloudUrl: `${origin}/files`, readFile: async (key) => store.get(key) ?? null })
  const invites = []
  const joined = []
  const transfer = (overrides = {}) =>
    createTeamTransfer({
      exporter,
      importer: importer({ invite: async (user) => (invites.push(user.importPlaceholder.email), user.importPlaceholder.emailVerified ? 'sent' : 'unverified') }),
      tickets: createTicketStore({ collection: db.tickets }),
      loadUser: (id) => db.users.findOne({ _id: id }),
      isTeamAdmin: async (user) => db.permissions.docs().some((row) => row.userId === user._id && row.orgId === user.orgId && row.claimId === 'admin'),
      isServerAdmin: async (userId) => db.permissions.docs().some((row) => row.userId === userId && row.claimId === 'uberMensch'),
      signer: { privateKey: pair.privateKey, publicKey: pair.publicKey },
      instance: { origin, name },
      ...overrides,
    })
  const put = (rows) => {
    for (const [collection, list] of Object.entries(rows)) for (const row of list) db[collection].rows.set(row._id, structuredClone(row))
  }
  return { joined, name, origin, db, files: store, importer, exporter, transfer, invites, put }
}

// The self-hosted server: team Acme (alice owns it, bob is in it), with a picture on a slate, a
// brand kit logo, a presentation picture, a board with a rule, two library items and a key.
function selfHosted() {
  const origin = 'https://boards.acme.test'
  const alice = id17('a', 1)
  const bob = id17('b', 1)
  const A = 'orgA0000000000001'
  const picture = `2026/11/01/u_${alice}_${id17('f', 1)}.png`
  const logo = `2026/11/01/u_${alice}_${id17('f', 2)}.png`
  const deckPicture = `2026/11/01/u_${bob}_${id17('f', 3)}.png`
  const s = server('self', origin, { [picture]: PNG, [logo]: LOGO, [deckPicture]: DECK })
  const board = catalogPreset('now-next-later')
  s.put({
    organizations: [{ _id: A, name: 'Acme', createdOn: 1 }],
    users: [
      { _id: alice, orgId: A, isOrgOwner: true, emails: [{ address: 'Alice@Acme.test', verified: true }], profile: { firstName: 'Alice', lastName: 'A' }, services: { password: { bcrypt: '$2b$10$SECRETHASH' } } },
      { _id: bob, orgId: A, emails: [{ address: 'bob@acme.test', verified: true }], profile: { firstName: 'Bob', lastName: 'B' } },
    ],
    permissions: [
      { _id: 'p1', userId: alice, orgId: A, claimId: 'admin' },
      { _id: 'p2', userId: bob, orgId: A, claimId: 'canViewUsers' },
      { _id: 'p3', userId: alice, claimId: 'uberMensch' },
    ],
    slates: [
      {
        _id: 'slateA1', shareId: 'aaaa000001', userId: alice, orgId: A,
        options: { id: 'slateA1', shareId: 'aaaa000001', name: 'Roadmap', isPublic: false, isPrivate: false, isUnlisted: true },
        nodes: [
          { options: { id: 'n1', text: 'Ship it', image: `${origin}/files/${picture}` } },
          { options: { id: 'n2', text: 'See notes', link: `${origin}/canvas/aaaa000002` } },
        ],
        creative: { model: board, revision: 3 },
      },
      { _id: 'slateA2', shareId: 'aaaa000002', userId: bob, orgId: A, options: { id: 'slateA2', shareId: 'aaaa000002', name: 'Notes', isPrivate: true }, nodes: [{ options: { id: 'n3', text: 'Plain note' } }] },
    ],
    comments: [{ _id: 'c1', slateId: 'slateA1', nodeId: 'n1', text: 'Looks good', createdByUserId: bob, mentionedTeamMembers: [alice] }],
    presentations: [{ _id: 'pr1', slateShareId: 'aaaa000001', userId: bob, orgId: A, isPublic: true, isPublished: true, name: 'Roadmap talk', direction: { steps: [{ image: { url: `${origin}/files/${deckPicture}` } }] } }],
    orgSettings: [
      { _id: 's1', orgId: A, type: 'logo', value: { logoType: 'squareLogo', name: 'acme.png', url: `${origin}/files/${logo}` }, deleted: false },
      { _id: 's2', orgId: A, type: 'color', value: { role: 'primary', hex: '#123456' } },
    ],
    providerKeys: [{ _id: 'k1', ownerType: 'org', ownerId: A, provider: 'openai-compatible', name: 'ours', baseUrl: 'https://llm.example.com/v1', model: 'm1', cipher: 'CIPHERSECRET', last4: 'abcd' }],
    aiChoices: [{ _id: 'org:' + A, use: { chat: 'team:ours' } }],
    libraryItems: [
      { _id: 'li1', kind: 'component', origin: 'user', status: 'published', authorId: alice, title: 'Launch board', summary: 'Plan a launch', category: 'planning', publishedVersion: 1, versionCount: 1 },
      { _id: 'li2', kind: 'component', origin: 'user', status: 'draft', authorId: bob, title: 'Retro', summary: 'Look back', draft: { kind: 'component', workshop: catalogPreset('now-next-later') } },
      { _id: 'builtin-x', kind: 'component', origin: 'builtin', status: 'published', authorId: null, title: 'Built in' },
    ],
    libraryVersions: [{ _id: 'li1:1', itemId: 'li1', n: 1, content: { kind: 'component', workshop: catalogPreset('now-next-later') } }],
  })
  return { ...s, A, alice, bob, picture, logo, deckPicture }
}

// Slatebox Cloud: alice has an account there in no team; dana owns team "Acme Cloud" where bob
// already is; erin is in dana's team but does not own it.
function cloud() {
  const s = server('cloud', 'https://app.slatebox.test')
  const D = 'orgD0000000000001'
  const ids = { alice: id17('x', 1), dana: id17('d', 1), bob: id17('y', 1), erin: id17('e', 1), guest: id17('g', 1) }
  s.put({
    organizations: [{ _id: D, name: 'Acme Cloud', createdOn: 5 }],
    users: [
      { _id: ids.alice, emails: [{ address: 'alice@acme.test', verified: true }], profile: { firstName: 'Alice', lastName: 'Cloud' } },
      { _id: ids.dana, orgId: D, isOrgOwner: true, emails: [{ address: 'dana@acme.test', verified: true }], profile: { firstName: 'Dana', lastName: 'D' } },
      { _id: ids.bob, orgId: D, emails: [{ address: 'BOB@acme.test', verified: true }], profile: { firstName: 'Bob', lastName: 'Cloud' } },
      { _id: ids.erin, orgId: D, emails: [{ address: 'erin@acme.test', verified: true }], profile: { firstName: 'Erin', lastName: 'E' } },
      { _id: ids.guest, isAnonymous: true, profile: { firstName: 'Guest' } },
    ],
    permissions: [
      { _id: 'q1', userId: ids.dana, orgId: D, claimId: 'admin' },
      { _id: 'q2', userId: ids.erin, orgId: D, claimId: 'admin' },
    ],
    orgSettings: [{ _id: 't1', orgId: D, type: 'color', value: { role: 'primary', hex: '#abcdef' } }],
    providerKeys: [{ _id: 'm1', ownerType: 'org', ownerId: D, provider: 'deepinfra', name: 'ours', cipher: 'CLOUDCIPHER' }],
  })
  return { ...s, D, ...ids }
}

async function collect(stream) {
  const parts = []
  for await (const part of stream) parts.push(part)
  return Buffer.concat(parts)
}
async function* from(bytes, size = 4096) {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size)
}

// "Export everything" on a server, as its team admin would: the archive's bytes.
async function exportTeam(srv, userId, passphrase = null) {
  const transfer = srv.transfer()
  const { downloadUrl } = await transfer.startExport(userId)
  const opened = await transfer.openExport(downloadUrl.split('/').pop(), passphrase)
  return collect(opened.stream)
}

// What each slate in an archive is, by name: its content hash as the exporter wrote it.
async function sentHashes(bytes, passphrase = null) {
  const out = {}
  const reader = readArchive(from(bytes), { passphrase })
  for (;;) {
    const next = await reader.next()
    if (next.done) return out
    if (next.value.s === 'slates') out[next.value.d.options.name] = next.value.h
  }
}

// A slate on the receiving server, hashed the way the exporter hashed it: files by their
// content, board rules on again (an import switches them off until reviewed).
function arrivedHash(srv, slate, from) {
  const copy = structuredClone(slate)
  const names = (url) => {
    if (url.startsWith(srv.origin + '/canvas/')) return from + url.slice(srv.origin.length) // a link to a slate that came along
    const key = url.startsWith(srv.origin + '/files/') ? url.slice(srv.origin.length + 7) : null
    return key && srv.files.has(key) ? 'sbx-file:' + sha(srv.files.get(key)) : url
  }
  for (const rule of copy.creative?.model?.behaviour?.rules || []) rule.on = true
  return contentHash(copy, names)
}

async function move(srv, userId, bytes, { passphrase = null, transfer = srv.transfer() } = {}) {
  const started = await transfer.startMove(userId)
  return { started, result: await transfer.receiveMove(started.uploadUrl.split('/').pop(), from(bytes), passphrase), transfer }
}

test('self-host to Cloud: the moved team arrives with identical slates, its files, brand kit, decks and library, and is the mover\'s once confirmed', async () => {
  const self = selfHosted()
  const sky = cloud()
  const bytes = await exportTeam(self, self.alice, 'correct horse battery staple')
  const sent = await sentHashes(bytes, 'correct horse battery staple')

  const { started, result, transfer } = await move(sky, sky.alice, bytes, { passphrase: 'correct horse battery staple' })
  assert.equal(started.into, 'new_team')
  assert.equal(started.maxBytes, MOVE_LIMITS.totalBytes)
  assert.ok(started.uploadUrl.startsWith('https://app.slatebox.test/team-transfer/move/'))
  assert.equal(result.state, 'pending')
  assert.equal(result.report.team.name, 'Acme')
  assert.equal(result.report.source.instance, 'https://boards.acme.test')
  assert.equal(result.report.source.signerKnown, false, 'another server signed it')

  // Pending: hidden, private, and nobody's yet.
  const staging = sky.db.organizations.docs().find((org) => org.teamImportId === result.importId)
  assert.equal(staging.hidden, true)
  assert.equal((await sky.db.users.findOne({ _id: sky.alice })).orgId, undefined)
  for (const slate of sky.db.slates.docs()) assert.equal(slate.options.isPrivate, true)

  const confirmed = await transfer.confirmMove(sky.alice, result.importId)
  assert.deepEqual([confirmed.state, confirmed.merged, confirmed.teamId, confirmed.seats.mover], ['confirmed', false, staging._id, 'Alice A'])
  assert.deepEqual(confirmed.invited, { sent: 0, needsConsent: [], mailDisabled: 0, unverified: [] }, 'nobody is invited unless the mover asks')
  assert.deepEqual(sky.invites, [])
  const team = sky.db.organizations.docs().find((org) => org._id === confirmed.teamId)
  assert.equal(team.hidden, undefined)
  assert.equal(team.createdByUserId, sky.alice)

  // The mover owns the team, with the owner's roles; their placeholder is gone; bob waits.
  const aliceNow = await sky.db.users.findOne({ _id: sky.alice })
  assert.deepEqual([aliceNow.orgId, aliceNow.isOrgOwner], [team._id, true])
  assert.deepEqual(sky.db.permissions.docs().filter((row) => row.userId === sky.alice).map((row) => [row.claimId, row.orgId]), [['admin', team._id]])
  const placeholders = sky.db.users.docs().filter((user) => user.importPlaceholder)
  assert.deepEqual(placeholders.map((user) => [user.profile.firstName, user.emails, user.services]), [['Bob', [], undefined]])

  // Identical slates: every slate's content hashes to what the self-hosted server sent.
  const slates = sky.db.slates.docs().filter((slate) => slate.orgId === team._id)
  assert.deepEqual(slates.map((slate) => slate.options.name).sort(), ['Notes', 'Roadmap'])
  for (const slate of slates) assert.equal(arrivedHash(sky, slate, self.origin), sent[slate.options.name], slate.options.name)
  const roadmap = slates.find((slate) => slate.options.name === 'Roadmap')
  const notes = slates.find((slate) => slate.options.name === 'Notes')
  assert.equal(roadmap.userId, sky.alice)
  assert.equal(notes.userId, placeholders[0]._id)
  assert.deepEqual([roadmap.options.isUnlisted, roadmap.options.isPrivate], [true, false], 'visibility comes back on confirm')
  assert.equal(roadmap.nodes[1].options.link, `${sky.origin}/canvas/${notes.shareId}`, 'a link to another slate of the team opens it on the server they are on now')
  assert.ok(roadmap.nodes[0].options.image.startsWith('https://app.slatebox.test/files/'))
  const comment = sky.db.comments.docs().find((row) => row.slateId === roadmap._id)
  assert.deepEqual([comment.createdByUserId, comment.mentionedTeamMembers], [placeholders[0]._id, [sky.alice]])

  // The brand kit's logo and the deck's picture moved too: Cloud serves its own copies.
  const logo = sky.db.orgSettings.docs().find((row) => row.orgId === team._id && row.type === 'logo')
  assert.ok(logo.value.url.startsWith('https://app.slatebox.test/files/'))
  assert.ok(sky.files.get(logo.value.url.slice(sky.origin.length + 7)).equals(LOGO))
  const deck = sky.db.presentations.docs().find((row) => row.orgId === team._id)
  assert.ok(sky.files.get(deck.direction.steps[0].image.url.slice(sky.origin.length + 7)).equals(DECK))
  assert.deepEqual([deck.isPublic, deck.isPublished], [true, true])

  // Library items wait in Cloud's review queue, each its author's submission (version 1);
  // built-ins never travel; nothing is published until Cloud's review approves it.
  const items = sky.db.libraryItems.docs()
  assert.deepEqual(items.map((item) => [item.title, item.status, item.reviewStatus, item.authorId === sky.alice ? 'alice' : item.authorId === placeholders[0]._id ? 'bob' : '?', item.importedLibrary.status]).sort(), [
    ['Launch board', 'submitted', 'submitted', 'alice', 'published'],
    ['Retro', 'submitted', 'submitted', 'bob', 'draft'],
  ])
  assert.deepEqual(confirmed.library, { submitted: 2 })
  for (const item of items) {
    assert.deepEqual([item.pendingVersion, item.versionCount, item.publishedVersion, item.draft], [1, 1, undefined, undefined])
    const version = sky.db.libraryVersions.docs().find((row) => row.itemId === item._id)
    assert.deepEqual([version.n, version.source, version.content.kind, version.createdBy, version.meta.title], [1, 'move', 'component', item.authorId, item.title])
    assert.ok(sky.db.libraryEvents.docs().some((row) => row.itemId === item._id && row.type === 'submitted' && row.version === 1))
  }

  // No secret crossed over; AI connections arrive without keys.
  const written = JSON.stringify(Object.fromEntries(Object.entries(sky.db).map(([name, c]) => [name, c.docs()])))
  for (const secret of ['$2b$10$SECRETHASH', 'CIPHERSECRET']) assert.equal(written.includes(secret), false, secret)
  assert.deepEqual(sky.db.providerKeys.docs().filter((row) => row.ownerId === team._id).map((row) => [row.name, row.cipher]), [['ours', null]])

  // Invites are the mover's choice, afterwards (teamImports.invite flow for a confirmed import).
  assert.equal((await transfer.getMove(sky.alice, result.importId)).state, 'confirmed')
})

test('a presentation\'s timetable arrives as this server checks it, never as the file has it', async () => {
  const self = selfHosted(), sky = cloud(), steps = [{ step: 'one', from: 0, to: 0 }], deck = await self.db.presentations.findOne({ _id: 'pr1' })
  const good = { v: 1, seconds: 5, steps, captions: [{ at: 0, to: 2, text: 'Hello' }] }, viewpoints = [{ sid: 'one', nodeIds: ['n1'], duration: 3000, narrative: '' }]
  self.put({ presentations: [{ ...deck, viewpoints, timetable: { ...good, run: 'alert(1)', cues: [{ kind: 'script', at: 1 }], scenes: [{ at: 0, title: 'x', go: { to: 'javascript:alert(1)', title: 'x' } }] } }, { ...deck, _id: 'pr2', viewpoints, timetable: { ...good, steps: [] } }] })
  await move(sky, sky.alice, await exportTeam(self, self.alice))
  const [first, second] = sky.db.presentations.docs().map(({ timetable }) => timetable ?? null).sort((a, b) => Number(!a) - Number(!b))
  assert.deepEqual(first, { ...good, scenes: [{ at: 0, title: 'x' }] }); assert.equal(second, null, 'one that does not fit its steps stays behind')
})

test('the words a slate was made from arrive with it, for its maker and people who may edit it; anyone else opens it without them', async () => {
  const MARK = 'only my own agent may know we close the Oslo office'
  const self = selfHosted()
  const sky = cloud()
  const mine = self.db.slates.rows.get('slateA2')
  Object.assign(mine.options, { creationBrief: MARK, startTalk: { v: 1, state: 'talk', brief: MARK }, up: { shareId: 'aaaa000001' } })
  self.db.libraryItems.rows.set('li3', { _id: 'li3', kind: 'slate', origin: 'user', status: 'draft', authorId: self.bob, title: 'Notes', summary: 'Notes', draft: { kind: 'slate', slate: { options: { name: 'Notes', creationBrief: MARK }, nodes: [] } } })
  const { result, transfer } = await move(sky, sky.alice, await exportTeam(self, self.alice))
  await transfer.confirmMove(sky.alice, result.importId)
  const slate = sky.db.slates.docs().find((row) => row.options.name === 'Notes')
  assert.deepEqual([slate.options.creationBrief, slate.options.startTalk.brief], [MARK, MARK], 'kept')
  assert.notEqual(slate.options.up.shareId, 'aaaa000001', 'the slate above by its new address')
  const maker = slate.userId
  assert.equal(sky.db.users.docs().find((row) => row._id === maker).importPlaceholder.email, 'bob@acme.test')
  for (const shared of [false, true]) {
    const row = { ...slate, options: { ...slate.options, ...(shared && { isPublic: true, isPrivate: false }) } }
    const type = shared ? 'public' : 'private'
    // who, whether they may open it, whether they get the words, and the talk
    for (const [who, opens, words, talk] of [[maker, true, true, true], ['editor', true, true, false], ['viewer', true, false, false], [sky.erin, shared, false, false], [null, shared, false, false]]) {
      const opened = await openSlateRole({
        findSlate: async () => structuredClone(row), findGrant: async () => null, isTeamAdmin: async () => false,
        listGrants: async () => [['editor', 'EDIT'], ['viewer', 'READ']].map(([userId, role]) => ({ _id: userId, slateId: row._id, type, userId, orgId: row.orgId, slateAccessPermissionId: role })),
      }, row.shareId, who ? { _id: who, orgId: who === sky.erin ? sky.D : row.orgId } : null)
      const name = `${who} ${type}`
      assert.equal(Boolean(opened), opens, name)
      if (!opened) continue
      const { options } = openAnswerFor({ accessLevel: opened.accessLevel, slateBase: opened.slate }, who).slateBase
      assert.equal(options.creationBrief ?? null, words ? MARK : null, name)
      assert.equal(JSON.stringify(options.startTalk ?? null).includes(MARK), talk, name)
      assert.equal(JSON.stringify(options).includes(MARK), words, name)
    }
  }
  const item = sky.db.libraryItems.docs().find((row) => row.kind === 'slate')
  const version = sky.db.libraryVersions.docs().find((row) => row.itemId === item._id)
  assert.ok(!JSON.stringify([libraryContentForReader(version?.content ?? item.draft), item.preview]).includes(MARK))
})

test('a pending move puts nothing in the review queue, and a discarded one leaves no library rows', async () => {
  const self = selfHosted()
  const sky = cloud()
  const { result, transfer } = await move(sky, sky.alice, await exportTeam(self, self.alice))
  assert.deepEqual(sky.db.libraryItems.docs().map((item) => item.status), ['draft', 'draft'])
  assert.equal(sky.db.libraryVersions.docs().length, 0)
  await transfer.discardMove(sky.alice, result.importId)
  assert.equal(sky.db.libraryItems.docs().length, 0)
})

test('Cloud to self-host: the same format goes back, and a round trip keeps every slate identical', async () => {
  const self = selfHosted()
  const sky = cloud()
  const out = await move(sky, sky.alice, await exportTeam(self, self.alice))
  await out.transfer.confirmMove(sky.alice, out.result.importId)
  const back = await exportTeam(sky, sky.alice)
  const original = await sentHashes(await exportTeam(self, self.alice))

  // A fresh self-hosted server whose first admin (in no team) moves the Cloud team in.
  const fresh = server('fresh', 'https://boards.fresh.test')
  const admin = id17('z', 1)
  fresh.put({ users: [{ _id: admin, emails: [{ address: 'alice@acme.test', verified: true }], profile: { firstName: 'Alice', lastName: 'Admin' } }], permissions: [{ _id: 'u1', userId: admin, claimId: 'uberMensch' }] })
  const home = await move(fresh, admin, back)
  const done = await home.transfer.confirmMove(admin, home.result.importId)
  const slates = fresh.db.slates.docs().filter((slate) => slate.orgId === done.teamId)
  assert.deepEqual(slates.map((slate) => slate.options.name).sort(), ['Notes', 'Roadmap'])
  for (const slate of slates) assert.equal(arrivedHash(fresh, slate, self.origin), original[slate.options.name], slate.options.name)
  assert.equal(fresh.db.libraryItems.docs().length, 2)
  assert.ok(fresh.db.orgSettings.docs().some((row) => row.type === 'logo' && row.value.url.startsWith('https://boards.fresh.test/files/')))
})

test('a move into the team you own merges: people already there take their seats, your brand kit and agent choices stay', async () => {
  const self = selfHosted()
  const sky = cloud()
  const { started, result, transfer } = await move(sky, sky.dana, await exportTeam(self, self.alice))
  assert.equal(started.into, 'your_team')
  const confirmed = await transfer.confirmMove(sky.dana, result.importId, { invite: true })
  assert.deepEqual([confirmed.merged, confirmed.teamId, confirmed.settings], [true, sky.D, 'kept_yours'])
  // No address of dana's in the archive: she takes the owner's seat. Bob is already in her team.
  assert.equal(confirmed.seats.mover, 'Alice A')
  assert.deepEqual(confirmed.seats.matched, ['bob@acme.test'])
  assert.equal(sky.db.organizations.docs().some((org) => org.teamImportId === result.importId), false, 'the hidden team is gone')

  const slates = sky.db.slates.docs().filter((slate) => slate.orgId === sky.D)
  assert.equal(slates.length, 2)
  assert.equal(slates.find((slate) => slate.options.name === 'Roadmap').userId, sky.dana)
  assert.equal(slates.find((slate) => slate.options.name === 'Notes').userId, sky.bob)
  assert.equal(sky.db.presentations.docs().find((row) => row.orgId === sky.D).userId, sky.bob)
  // Dana and bob keep their own roles; no placeholder is left; nobody to invite.
  assert.equal(sky.db.users.docs().filter((user) => user.importPlaceholder).length, 0)
  assert.deepEqual(sky.db.permissions.docs().filter((row) => row.orgId === sky.D).map((row) => [row.userId, row.claimId]).sort(), [[sky.dana, 'admin'], [sky.erin, 'admin']].sort())
  assert.equal(confirmed.invited.sent, 0)
  // The team's own brand kit and connection named "ours" win.
  assert.deepEqual(sky.db.orgSettings.docs().filter((row) => row.orgId === sky.D).map((row) => row._id), ['t1'])
  assert.deepEqual(sky.db.providerKeys.docs().filter((row) => row.ownerId === sky.D).map((row) => row._id), ['m1'])
})

test('a move into a team that is being deleted: refused, nothing has changed, and it is confirmed or discarded later as before', async () => {
  const self = selfHosted()
  const bytes = await exportTeam(self, self.alice)
  for (const then of ['confirmed', 'discarded']) {
    const sky = cloud()
    let deleting = true
    const transfer = sky.transfer({ importer: sky.importer({ intoTeam: async (_orgId, join) => (deleting ? null : join()) }) })
    const { result } = await move(sky, sky.dana, bytes, { transfer })
    const rows = () => ['users', 'slates', 'presentations', 'permissions', 'organizations', 'orgSettings'].map((name) => sky.db[name].docs())
    const before = structuredClone(rows())
    // asked twice: the second refusal finds it as the first did
    for (let i = 0; i < 2; i += 1) await assert.rejects(transfer.confirmMove(sky.dana, result.importId), { status: 409, code: 'team_deleting', message: 'This team is being deleted, so nobody can join it.' })
    assert.equal(sky.db.imports.docs()[0].state, 'pending')
    assert.deepEqual(rows(), before)
    deleting = false
    if (then === 'discarded') {
      await transfer.discardMove(sky.dana, result.importId)
      assert.equal(sky.db.slates.docs().length, 0)
      continue
    }
    assert.equal((await transfer.confirmMove(sky.dana, result.importId)).state, 'confirmed')
    // open to whoever they were open to
    const roadmap = sky.db.slates.docs().find((slate) => slate.options.name === 'Roadmap')
    assert.deepEqual([roadmap.orgId, roadmap.options.isUnlisted, roadmap.options.isPrivate, roadmap.importedVisibility], [sky.D, true, false, undefined])
    const talk = sky.db.presentations.docs()[0]
    assert.deepEqual([talk.isPublic, talk.isPublished], [true, true])
  }
})

test('a move into no team with others in it invites only when the mover asks, and only verified addresses', async () => {
  const self = selfHosted()
  const sky = cloud()
  const { result, transfer } = await move(sky, sky.alice, await exportTeam(self, self.alice))
  const confirmed = await transfer.confirmMove(sky.alice, result.importId, { invite: true })
  assert.deepEqual(confirmed.invited, { sent: 1, needsConsent: [], mailDisabled: 0, unverified: [] })
  assert.deepEqual(sky.invites, ['bob@acme.test'])
})

test('who may move: a team owner or someone in no team, only their own move, one at a time, and the team must not change', async () => {
  const self = selfHosted()
  const sky = cloud()
  const bytes = await exportTeam(self, self.alice)
  const transfer = sky.transfer()
  await assert.rejects(transfer.startMove(sky.erin), { status: 403, code: 'team_owner_required' })
  await assert.rejects(transfer.startMove(sky.bob), { status: 403, code: 'team_owner_required' })
  await assert.rejects(transfer.startMove(sky.guest), { status: 403, code: 'forbidden' })
  await assert.rejects(transfer.startMove('ghost'), { status: 403, code: 'forbidden' })

  const { result } = await move(sky, sky.alice, bytes, { transfer })
  await assert.rejects(transfer.startMove(sky.alice), { status: 409, code: 'move_pending' })
  for (const other of [sky.dana, sky.erin])
    for (const call of [() => transfer.getMove(other, result.importId), () => transfer.confirmMove(other, result.importId), () => transfer.discardMove(other, result.importId)])
      await assert.rejects(call(), { status: 404, code: 'not_found' })
  // A server administrator's import confirm is not how a move is confirmed.
  sky.put({ permissions: [{ _id: 'root', userId: sky.dana, claimId: 'uberMensch' }] })
  await assert.rejects(transfer.confirmImport(sky.dana, result.importId), { status: 409, code: 'is_a_move' })
  assert.deepEqual((await transfer.listMoves(sky.alice)).map((record) => record._id), [result.importId])

  // Alice joins a team between upload and confirm: the move no longer fits.
  await sky.db.users.updateOne({ _id: sky.alice }, { $set: { orgId: sky.D } })
  await assert.rejects(transfer.confirmMove(sky.alice, result.importId), { code: 'team_owner_required' })
  await sky.db.users.updateOne({ _id: sky.alice }, { $unset: { orgId: 1 } })
  await transfer.discardMove(sky.alice, result.importId)
  assert.equal(sky.db.slates.docs().length, 0, 'a discarded move leaves nothing')

  // Asked in no team, uploaded after joining one: refused, nothing written.
  const started = await transfer.startMove(sky.alice)
  await sky.db.users.updateOne({ _id: sky.alice }, { $set: { orgId: 'orgOther000000001', isOrgOwner: true } })
  sky.put({ permissions: [{ _id: 'own', userId: sky.alice, orgId: 'orgOther000000001', claimId: 'admin' }] })
  await assert.rejects(transfer.receiveMove(started.uploadUrl.split('/').pop(), from(bytes)), { status: 409, code: 'team_changed' })
  assert.equal(sky.db.slates.docs().length, 0)
})

test('the same archive moved twice is one move, and nothing is written twice', async () => {
  const self = selfHosted()
  const sky = cloud()
  const bytes = await exportTeam(self, self.alice)
  const { result, transfer } = await move(sky, sky.alice, bytes)
  await transfer.confirmMove(sky.alice, result.importId)
  const counts = () => Object.fromEntries(Object.entries(sky.db).filter(([name]) => !['tickets', 'imports'].includes(name)).map(([name, c]) => [name, c.docs().length]))
  const before = counts()
  const filesBefore = sky.files.size
  const again = await move(sky, sky.alice, bytes, { transfer })
  assert.deepEqual([again.result.importId, again.result.state, again.result.duplicate], [result.importId, 'confirmed', true])
  assert.deepEqual(counts(), before)
  assert.equal(sky.files.size, filesBefore, 'the second copy\'s files are deleted again')
  assert.equal(sky.db.imports.docs().length, 1)
  // A fresh export (a new archive) of the same team is a new move.
  const fresh = await exportTeam(self, self.alice)
  sky.put({ users: [{ _id: id17('w', 1), emails: [{ address: 'wes@acme.test', verified: true }], profile: { firstName: 'Wes' } }] })
  const other = await move(sky, id17('w', 1), fresh, { transfer })
  assert.notEqual(other.result.importId, result.importId)
})

test('a move holds at most its limit, and one too large leaves nothing behind', async () => {
  const self = selfHosted()
  const sky = cloud()
  const bytes = await exportTeam(self, self.alice)
  const transfer = sky.transfer({ moveLimits: { ...LIMITS, totalBytes: 2000 } })
  const started = await transfer.startMove(sky.alice)
  assert.equal(started.maxBytes, 2000)
  await assert.rejects(transfer.receiveMove(started.uploadUrl.split('/').pop(), from(bytes)), (error) => error.status === 413 || error.code === 'too_large')
  assert.equal(sky.db.slates.docs().length, 0)
  assert.equal(sky.db.organizations.docs().length, 1)
  assert.equal(sky.files.size, 0)
})

test('the move route takes the archive and answers 201, then 200 with the first move for the same archive', async (t) => {
  const self = selfHosted()
  const sky = cloud()
  const bytes = await exportTeam(self, self.alice)
  const transfer = sky.transfer()
  const app = express()
  mountTeamTransfer(app, transfer, { express })
  const listener = app.listen(0)
  t.after(() => listener.close())
  const base = `http://127.0.0.1:${listener.address().port}`
  const send = async () => {
    const { uploadUrl } = await transfer.startMove(sky.alice)
    const path = new URL(uploadUrl).pathname
    return fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes })
  }
  const first = await send()
  assert.equal(first.status, 201)
  const body = await first.json()
  await transfer.confirmMove(sky.alice, body.importId)
  const second = await send()
  assert.equal(second.status, 200)
  assert.deepEqual([(await second.json()).importId], [body.importId])
  const wrong = await fetch(base + '/team-transfer/move/' + 'x'.repeat(43), { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes })
  assert.equal(wrong.status, 404)
})

test('the move actions: a token needs team:move, and none of them is bound into exec scripts', async () => {
  const sky = cloud()
  const registry = createAppRegistry({ deps: { teamTransfer: sky.transfer() } })
  // teamId: the team the token was made in, null for a person in none (as api-token-core.mjs stores it)
  const agent = (userId, scopes, teamId = null) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 'CLI', scopes, teamId })
  await assert.rejects(registry.run(agent(sky.alice, ['team:import', 'team:export']), 'teamMove.start', {}), { code: 'insufficient_scope' })
  const started = await registry.run(agent(sky.alice, ['team:move']), 'teamMove.start', {})
  assert.equal(started.body.into, 'new_team')
  assert.deepEqual((await registry.run(agent(sky.alice, ['team:move']), 'teamMove.list', {})).body, { moves: [] })
  await assert.rejects(registry.run(agent(sky.erin, ['team:move'], 'orgD0000000000001'), 'teamMove.start', {}), { code: 'team_owner_required' })
  assert.equal(registry.get('teamMove.confirm').confirm, true)
  assert.equal(registry.get('teamMove.discard').destructive, true)
  assert.ok(registry.scopes.includes('team:move'))
})

test('a slate whose exporter hashed options.shareId (the share address inside its options) still reads', async () => {
  const { contentHash: _h, matchesContentHash } = await import('../web/app/server/team-export/format.mjs')
  const { slateContent, canonicalJson } = await import('../web/app/server/team-export/format.mjs')
  const slate = { _id: 's', shareId: 'abc', options: { id: 's', shareId: 'abc', name: 'X' }, nodes: [{ options: { text: 'hi' } }] }
  const legacy = createHash('sha256').update(canonicalJson(slateContent(slate, undefined, { keepOptionShareId: true }))).digest('hex')
  assert.ok(matchesContentHash(slate, undefined, legacy))
  assert.ok(matchesContentHash(slate, undefined, _h(slate)))
  assert.equal(matchesContentHash({ ...slate, nodes: [] }, undefined, legacy), false)
  // The share address inside options is identity: a moved slate hashes the same.
  assert.equal(_h(slate), _h({ ...slate, shareId: 'xyz', options: { ...slate.options, shareId: 'xyz' } }))
})

test('no staff review, but at most MOVES_PER_DAY moves a day per person, each step in the audit trail, and moves listed for administrators', async () => {
  const self = selfHosted()
  const sky = cloud()
  let clock = Date.parse('2026-11-24T10:00:00Z')
  const audit = []
  const transfer = sky.transfer({ now: () => clock, importer: sky.importer({ now: () => clock }), audit: async (entry) => audit.push(entry) })
  assert.equal(MOVES_PER_DAY, 3)
  for (let i = 0; i < MOVES_PER_DAY; i += 1) {
    const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
    await transfer.discardMove(sky.alice, result.importId)
    clock += 60_000
  }
  await assert.rejects(transfer.startMove(sky.alice), { status: 429, code: 'move_limit' })
  // Addresses asked for in a row are each still one move: counted again at upload.
  assert.deepEqual(audit.filter((row) => row.type === 'team-move-uploaded').length, 3)
  assert.deepEqual(audit.filter((row) => row.type === 'team-move-discarded').length, 3)
  assert.ok(audit.some((row) => row.type === 'team-move-limit' && row.userId === sky.alice))
  const uploaded = audit.find((row) => row.type === 'team-move-uploaded')
  assert.deepEqual([uploaded.userId, uploaded.teamName, uploaded.source, uploaded.signerKnown, uploaded.intoOrgId], [sky.alice, 'Acme', 'https://boards.acme.test', false, null])
  // Someone else is not limited by alice's moves; a day later alice may move again.
  await transfer.startMove(sky.dana)
  clock += 24 * 60 * 60 * 1000
  const later = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
  const done = await transfer.confirmMove(sky.alice, later.result.importId)
  assert.ok(audit.some((row) => row.type === 'team-move-confirmed' && row.importId === later.result.importId && row.library === 2 && row.merged === false))
  assert.equal(done.state, 'confirmed')
  // Two addresses at once, then two uploads, when one move is left: the second upload is refused.
  const busy = server('busy', 'https://busy.test')
  busy.put({ users: [{ _id: 'u0000000000000001', emails: [{ address: 'u@busy.test', verified: true }] }] })
  const t2 = busy.transfer({ movesPerDay: 1 })
  const a = await t2.startMove('u0000000000000001')
  const b = await t2.startMove('u0000000000000001')
  const bytes = await exportTeam(self, self.alice)
  await t2.receiveMove(a.uploadUrl.split('/').pop(), from(bytes))
  await assert.rejects(t2.receiveMove(b.uploadUrl.split('/').pop(), from(bytes)), { status: 429, code: 'move_limit' })
  // Administrators see moves among the imports, with who moved each.
  sky.put({ permissions: [{ _id: 'root', userId: sky.dana, claimId: 'uberMensch' }] })
  // (discarded moves are not listed; the audit trail keeps them)
  const rows = await transfer.listImports(sky.dana)
  assert.deepEqual(rows.map((row) => [row._id, row.state]), [[later.result.importId, 'confirmed']])
  for (const row of rows) assert.equal(row.movedBy, 'alice@acme.test')
  const registry = createAppRegistry({ deps: { teamTransfer: transfer } })
  const listed = await registry.run({ kind: 'person', userId: sky.dana, tokenId: null, tokenName: null, scopes: registry.scopes }, 'teamImports.list', {})
  assert.ok(listed.body.imports.every((row) => row.kind === 'move' && row.movedBy === 'alice@acme.test'))
})

// Cloud with real placeholder invitations (invite.mjs), mail on, and a way to ask an existing account to join.
// mail: false is a server that sends no email.
function cloudWithMail({ mail = true, now = Date.now } = {}) {
  const sky = cloud()
  const sent = { enrollments: [], asked: [] }
  const invite = createPlaceholderInvite({
    users: sky.db.users,
    mailAvailable: () => mail,
    sendEnrollment: async (userId, email) => sent.enrollments.push(email),
    askToJoin: async ({ email, token, account }) => sent.asked.push({ email, token, account: account._id }),
    joinUrl: (token) => `${sky.origin}/team-move/join?token=${token}`,
    now,
  })
  const transfer = sky.transfer({ importer: sky.importer({ invite, hashToken: hashJoinToken, mailHere: () => mail, now }) })
  return { sky, sent, transfer }
}

test('people who are turned off come with their work and without a role, and the mover picks whom to invite', async () => {
  const OLD = 'orgA0000000000001'
  const off = {
    'their account': { set: { isDisabled: true }, members: 2 },
    "their company's sign-in": { set: { services: { sso: { revokedAt: new Date() } } }, members: 2 },
    'their place in the team': { set: { teams: [{ orgId: OLD, disabled: true }] }, members: 2 },
    // turning a place off moves the current team away
    'their place, in no other team': { set: { orgId: null, teams: [{ orgId: OLD, disabled: true, owner: true }] }, members: 1 },
    'their place, now in another team': { set: { orgId: 'orgX0000000000001', teams: [{ orgId: OLD, disabled: true }, { orgId: 'orgX0000000000001' }] }, members: 1 },
  }
  const NOTE = 'Turned off in the old team, so not invited: Bob B (bob@acme.test). Their work is in their name. You can invite them yourself.'
  for (const [what, { set, members }] of Object.entries(off)) {
    const self = selfHosted()
    await self.db.users.updateOne({ _id: self.bob }, { $set: set })
    assert.equal((await self.exporter.preflight(OLD)).members, members, what + ': the people a move is paid for stay the same')
    const { sky, sent, transfer } = cloudWithMail()
    sky.db.users.rows.delete(sky.bob)
    const bytes = await exportTeam(self, self.alice)
    const { result } = await move(sky, sky.alice, bytes, { transfer })
    assert.equal(result.report.skipped.some((entry) => entry.section === 'members'), false, what)
    assert.equal(result.report.note, NOTE, what)
    const { invited, seats } = await transfer.confirmMove(sky.alice, result.importId, { invite: true })
    assert.deepEqual([invited.sent, invited.unverified, invited.turnedOff, seats.waiting, sent.enrollments], [0, [], ['bob@acme.test'], ['Bob B (bob@acme.test): turned off in the old team, so not invited'], []], what)
    const seat = sky.db.users.docs().find((user) => user.importPlaceholder)
    assert.equal(seat.isOrgOwner, false)
    assert.equal(sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, seat._id, 'his slate waits in his name')
    assert.deepEqual(sky.db.permissions.docs().filter((row) => row.userId === seat._id), [], 'and no role')
    // the invitations again: still not him; asked for by address, he is invited, and is not listed after that
    assert.deepEqual((await transfer.inviteMoved(sky.alice, result.importId)).invited.turnedOff, ['bob@acme.test'])
    assert.deepEqual(sent.enrollments, [])
    await transfer.inviteMoved(sky.alice, result.importId, { email: 'bob@acme.test' })
    assert.deepEqual(sent.enrollments, ['bob@acme.test'])
    const later = await transfer.inviteMoved(sky.alice, result.importId)
    assert.deepEqual([later.invited.turnedOff || [], later.now.turnedOff || [], sent.enrollments.length], [[], [], 1], what)
  }
})

test('a team counts who a move is paid for, and names who comes with their work and isn\'t', async () => {
  const OLD = 'orgA0000000000001'
  for (const [what, set] of [
    ['their account', { isDisabled: true }],
    ["their company's sign-in", { services: { sso: { revokedAt: new Date() } } }],
    ['their place, in no other team', { orgId: null, teams: [{ orgId: OLD, disabled: true, owner: true }] }],
  ]) {
    const self = selfHosted()
    const { seats: before } = await self.exporter.preflight(OLD)
    await self.db.users.updateOne({ _id: self.bob }, { $set: set })
    const summary = await self.exporter.preflight(OLD)
    assert.deepEqual([summary.seats, summary.turnedOff], [before - 1, [{ name: 'Bob B', email: 'bob@acme.test' }]], what)
  }
})

test('the owner of the old team is turned off there: an admin moves the team, and the owner\'s place waits', async () => {
  const { sky, done } = await moved({
    there: async (self) => { await self.db.users.updateOne({ _id: self.alice }, { $set: { isDisabled: true } }); self.put({ permissions: [{ _id: 'p9', userId: self.bob, orgId: self.A, claimId: 'admin' }] }) },
    here: async (cloudHere) => { await cloudHere.db.users.updateOne({ _id: cloudHere.alice }, { $set: { emails: [{ address: 'zoe@acme.test', verified: true }] } }) },
    by: 'bob',
  })
  const owner = sky.db.slates.docs().find((slate) => slate.options.name === 'Roadmap').userId
  assert.equal(sky.db.users.rows.get(owner).importPlaceholder?.email, 'alice@acme.test')
  assert.equal(done.seats.mover, null)
  assert.ok(done.seats.waiting.includes('Alice A (alice@acme.test): turned off in the old team, so not invited'), JSON.stringify(done.seats))
  assert.deepEqual([sky.db.users.rows.get(sky.alice).orgId, sky.db.users.rows.get(sky.alice).isOrgOwner], [done.teamId, true], 'and the new team is the mover\'s')
})

test('someone who has left the old team is not in the file, and their slate goes to the mover', async () => {
  const self = selfHosted()
  await self.db.users.updateOne({ _id: self.bob }, { $set: { orgId: null, teams: [] } })
  const { sky, sent, transfer } = cloudWithMail()
  sky.db.users.rows.delete(sky.bob)
  const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
  await transfer.confirmMove(sky.alice, result.importId, { invite: true })
  await transfer.inviteMoved(sky.alice, result.importId)
  assert.deepEqual([sent.enrollments, sent.asked, sky.db.users.docs().filter((user) => user.importPlaceholder).length], [[], [], 0])
  assert.equal(JSON.stringify(result.report).includes('bob@'), false)
  assert.equal(sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, sky.alice)
})

test('people whose place in the new team is off: they are not asked to join until it is on again', async () => {
  for (const already of [false, true]) {
    const self = selfHosted()
    const { sky, sent, transfer } = cloudWithMail()
    const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
    const turnOff = (teamId) => sky.db.users.updateOne({ _id: sky.bob }, { $set: { orgId: null, teams: [{ orgId: teamId, disabled: true }] } })
    const staging = sky.db.users.docs().find((user) => user.importPlaceholder).orgId
    if (!already) await turnOff(staging)
    const { invited, teamId } = await transfer.confirmMove(sky.alice, result.importId, { invite: true })
    if (!already) { assert.deepEqual([sent.asked, invited.needsConsent], [[], ['bob@acme.test']]); continue }
    assert.equal(sent.asked.length, 1)
    await turnOff(teamId)
    await assert.rejects(transfer.joinMoved(sky.bob, sent.asked[0].token), { code: 'forbidden' })
    assert.equal(sky.db.users.rows.get(sky.bob).orgId, null)
  }
})

test('the mover gets one answer for every account, and an account that is off accepts once it is on', async () => {
  const states = { active: {}, 'turned off': { isDisabled: true }, 'removed by its company': { services: { sso: { revokedAt: new Date() } } }, 'turned off in another team': { teams: [{ orgId: 'orgX0000000000001', disabled: true }] } }
  for (const [what, fields] of Object.entries(states)) {
    const self = selfHosted()
    const { sky, sent, transfer } = cloudWithMail()
    await sky.db.users.updateOne({ _id: sky.bob }, { $set: { orgId: null, ...fields } })
    const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
    const { invited } = await transfer.confirmMove(sky.alice, result.importId, { invite: true })
    assert.deepEqual([invited.asked, invited.needsConsent, invited.turnedOff], [['bob@acme.test'], [], undefined], what)
    if (what === 'turned off' || what === 'removed by its company') await assert.rejects(transfer.joinMoved(sky.bob, sent.asked[0].token), { status: 403 }, what)
    else assert.ok(await transfer.joinMoved(sky.bob, sent.asked[0].token), what)
  }
})

/** Every role a team can give, held on the old server by two people: one new here, one with an account here in no team. */
async function withRoles({ into }) {
  const self = selfHosted()
  const carl = id17('c', 1)
  self.put({
    users: [{ _id: carl, orgId: self.A, emails: [{ address: 'carl@acme.test', verified: true }], profile: { firstName: 'Carl', lastName: 'C' } }],
    permissions: ROLES_THERE.flatMap((claimId) => [self.bob, carl].map((userId) => ({ _id: `r-${userId}-${claimId}`, userId, orgId: self.A, claimId }))),
  })
  const { sky, sent, transfer } = cloudWithMail()
  sky.db.users.rows.delete(sky.bob)
  const CARL = id17('w', 1)
  sky.put({ users: [{ _id: CARL, emails: [{ address: 'carl@acme.test', verified: true }], profile: { firstName: 'Carl', lastName: 'Cloud' } }] })
  const mover = into ? sky.dana : sky.alice
  const { result } = await move(sky, mover, await exportTeam(self, self.alice), { transfer })
  const before = sky.db.permissions.docs().filter((row) => !row.teamImportId)
  const done = await transfer.confirmMove(mover, result.importId, { invite: true })
  await transfer.joinMoved(CARL, sent.asked.find((row) => row.email === 'carl@acme.test').token)
  const bob = sky.db.users.docs().find((user) => user.importPlaceholder?.email === 'bob@acme.test')._id
  const rolesOf = (userId) => sky.db.permissions.docs().filter((row) => row.userId === userId && row.orgId === done.teamId).map((row) => row.claimId).sort()
  return { sky, transfer, result, done, before, mover, people: { bob: rolesOf(bob), carl: rolesOf(CARL) }, rolesOf, CARL }
}
const ROLES_THERE = ['admin', 'canAddUsers', 'canEditUsers']

test('a team that moves into another: everybody who comes is a member there, and the mover reads who had which role', async () => {
  const { sky, result, done, before, people, rolesOf, CARL } = await withRoles({ into: true })
  assert.deepEqual(people, { bob: [], carl: [] })
  assert.deepEqual(sky.db.permissions.docs().filter((row) => row.orgId === sky.D), before.filter((row) => row.orgId === sky.D), 'the team has the roles it had')
  assert.deepEqual([rolesOf(sky.dana), sky.db.users.rows.get(sky.dana).isOrgOwner, sky.db.users.rows.get(CARL).orgId], [['admin'], true, sky.D])
  const said = 'Everybody who comes is a member of your team, without the role they had: Bob B (Admin), Carl C (Admin). You can give roles on the team page.'
  assert.equal(result.report.note, said)
  assert.ok(done.seats.note.startsWith(said), done.seats.note)
  assert.equal(sky.db.permissions.docs().some((row) => !sky.db.organizations.rows.has(row.orgId) && row.orgId), false, 'and none is left of the team that went')
})

test('a file from an older server does not say who was turned off: the mover reads that before the move, and what to do', async () => {
  const self = selfHosted()
  const file = await exportTeam(self, self.alice)
  const lines = []
  let head = null
  for await (const line of readArchive(from(file))) {
    if (line.t === 'head') head = line
    else if (line.t !== 'end') lines.push(line)
  }
  assert.equal(head.turnedOff, true)
  const { turnedOff: _none, t: _t, ...older } = head
  const SAYS = "This file comes from an older server and doesn't say who was turned off there, so they would be invited like everyone else. If somebody was, update that server and export the team again before you go on."
  for (const [what, mark, said] of [['today', { turnedOff: true }, false], ['an older one', {}, true]]) {
    const again = await collect(writeArchive((async function* () { yield* lines })(), { head: { ...older, ...mark } }))
    const { result } = await move(cloud(), id17('x', 1), again)
    assert.equal(Boolean(result.report.note?.includes(SAYS)), said, what)
  }
  const { result } = await move(cloud(), id17('x', 1), file)
  assert.equal(result.report.note, undefined, 'nobody was turned off, and the file says so')
})

test('what a move had to say when it went live is read later too, also once nobody waits', async () => {
  const { sky, transfer, result, done, mover } = await withRoles({ into: true })
  const said = 'Everybody who comes is a member of your team, without the role they had: Bob B (Admin), Carl C (Admin). You can give roles on the team page.'
  assert.ok(done.seats.note.startsWith(said))
  const read = async () => (await transfer.getMove(mover, result.importId)).seats
  assert.deepEqual([(await read()).note.startsWith(said), (await read()).note.split(said).length], [true, 2], 'once')
  const rest = await transfer.inviteMoved(mover, result.importId)
  for (const seats of [rest.seats, await read()]) assert.deepEqual([seats.waiting, seats.note], [[], said])
  assert.equal(sky.db.imports.docs().find((row) => row._id === result.importId).seats.note, done.seats.note, 'the answer of the confirm is kept as it was')
})

test('a team that moves as a new one keeps its roles', async () => {
  const { people, result, rolesOf, mover } = await withRoles({ into: false })
  assert.deepEqual(people, { bob: [...ROLES_THERE, 'canViewUsers'].sort(), carl: ROLES_THERE })
  assert.deepEqual([rolesOf(mover), result.report.note], [['admin'], undefined])
})

test('an invitation from a move that went live before: whoever accepts is a member too', async () => {
  const self = selfHosted()
  const { sky, sent, transfer } = cloudWithMail()
  await sky.db.users.updateOne({ _id: sky.bob }, { $set: { orgId: null } })
  const { result } = await move(sky, sky.dana, await exportTeam(self, self.alice), { transfer })
  await transfer.confirmMove(sky.dana, result.importId, { invite: true })
  const place = sky.db.users.docs().find((user) => user.importPlaceholder)
  sky.put({ permissions: [{ _id: 'older', userId: place._id, orgId: sky.D, claimId: 'admin', teamImportId: result.importId }] })
  await transfer.joinMoved(sky.bob, sent.asked[0].token)
  assert.deepEqual([sky.db.users.rows.get(sky.bob).orgId, sky.db.permissions.docs().filter((row) => row.orgId === sky.D).map((row) => row.userId).sort()], [sky.D, [sky.dana, sky.erin].sort()])
})

test('a move that went live before: whoever has no account here yet is invited as a member, and keeps what the team\'s owner gave', async () => {
  for (const byAddress of [false, true]) {
    const self = selfHosted()
    const { sky, sent, transfer } = cloudWithMail()
    sky.db.users.rows.delete(sky.bob)
    const { result } = await move(sky, sky.dana, await exportTeam(self, self.alice), { transfer })
    await transfer.confirmMove(sky.dana, result.importId, { invite: false })
    const place = sky.db.users.docs().find((user) => user.importPlaceholder?.email === 'bob@acme.test')._id
    sky.put({ permissions: [{ _id: 'older', userId: place, orgId: sky.D, claimId: 'admin', teamImportId: result.importId }, { _id: 'given', userId: place, orgId: sky.D, claimId: 'canViewUsers' }] })
    await transfer.inviteMoved(sky.dana, result.importId, byAddress ? { email: 'bob@acme.test' } : {})
    assert.deepEqual(sent.enrollments, ['bob@acme.test'])
    assert.deepEqual(sky.db.permissions.docs().filter((row) => row.userId === place).map((row) => row._id), ['given'], `by address: ${byAddress}`)
    // by now it is an account of its own: its roles are its team's matter
    await sky.db.users.updateOne({ _id: place }, { $set: { emails: [{ address: 'bob@acme.test', verified: true }] } })
    sky.put({ permissions: [{ _id: 'later', userId: place, orgId: sky.D, claimId: 'admin', teamImportId: result.importId }] })
    await transfer.inviteMoved(sky.dana, result.importId)
    assert.equal(sky.db.permissions.docs().some((row) => row._id === 'later'), true)
  }
})

test('an address nobody confirmed gives nobody a seat by itself, neither a member nor the mover: it waits until that person accepts an invitation', async () => {
  const names = ['slates', 'presentations', 'comments', 'libraryItems', 'permissions', 'snapshots', 'slateAccess']
  /** Everything the import wrote that names this person. */
  const theirs = (sky, userId) => names.flatMap((name) => sky.db[name].docs().filter((row) => row.teamImportId && [row.userId, row.createdByUserId, row.authorId, row.owningUserId].includes(userId)).map((row) => `${name} ${row._id}`))
  const typed = (address) => [{ address, verified: false }]
  // On the old server somebody typed bob's address and never confirmed it. The real bob is in dana's team here.
  // Or bob confirmed it there, and here a member of dana's team only typed it.
  for (const where of ['there', 'here']) {
    const self = selfHosted()
    const { sky, sent, transfer } = cloudWithMail()
    const other = where === 'there' ? self : sky
    await other.db.users.updateOne({ _id: other.bob }, { $set: { emails: typed('bob@acme.test') } })
    const { result } = await move(sky, sky.dana, await exportTeam(self, self.alice), { transfer })
    const confirmed = await transfer.confirmMove(sky.dana, result.importId, { invite: true })
    assert.deepEqual(confirmed.seats.matched, [], where)
    assert.deepEqual(theirs(sky, sky.bob), [], `${where}: nothing of the seat is his`)
    const seat = sky.db.users.docs().find((user) => user.importPlaceholder?.email === 'bob@acme.test')
    assert.equal(sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, seat._id, `${where}: it stays with the seat`)
    assert.ok(['presentations', 'comments', 'libraryItems'].every((name) => theirs(sky, seat._id).some((row) => row.startsWith(name))), where)
    // the mover reads who waits; asked, once she checked the address, he has all of it when he accepts
    if (where === 'there') {
      assert.deepEqual([confirmed.invited.unverified, sent.asked], [['bob@acme.test'], []])
      assert.equal((await transfer.inviteMoved(sky.dana, result.importId, { email: 'bob@acme.test' })).outcome, 'asked')
    }
    assert.deepEqual(sent.asked.map((row) => [row.email, row.account]), [['bob@acme.test', sky.bob]], where)
    assert.deepEqual(theirs(sky, sky.bob), [], `${where}: asked is not accepted`)
    await transfer.joinMoved(sky.bob, sent.asked[0].token)
    assert.equal(sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, sky.bob, where)
    assert.equal(sky.db.users.docs().some((user) => user._id === seat._id), false, where)
  }
  // The mover: not the seat of somebody who only typed her address, and not the owner's either.
  const self = selfHosted()
  await self.db.users.updateOne({ _id: self.bob }, { $set: { emails: typed('alice@acme.test') } })
  await self.db.users.updateOne({ _id: self.alice }, { $set: { emails: [{ address: 'alice@old.test', verified: true }] } })
  const { sky, transfer } = cloudWithMail()
  const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
  const confirmed = await transfer.confirmMove(sky.alice, result.importId, { invite: true })
  assert.deepEqual([confirmed.seats.mover, confirmed.invited.unverified], [null, ['alice@acme.test']])
  assert.deepEqual(whose(sky), { Roadmap: 'waits for alice@old.test', Notes: 'waits for alice@acme.test' })
})

const withoutAlice = (sky) => sky.db.users.rows.delete(sky.alice)
const typedOnly = (address) => [{ address, verified: false }]
const sure = (address) => [{ address, verified: true }]
/** Whose each slate is on Cloud now: alice, bob, dana, or the place that waits. */
const whose = (sky) => Object.fromEntries(sky.db.slates.docs().map((slate) => {
  const known = ['alice', 'bob', 'dana', 'erin'].find((name) => sky[name] === slate.userId)
  return [slate.options.name, known || `waits for ${sky.db.users.docs().find((user) => user._id === slate.userId)?.importPlaceholder?.email}`]
}))
const rights = (sky, userId, orgId) => sky.db.permissions.docs().filter((row) => row.userId === userId && row.orgId === orgId).map((row) => row.claimId)
/** A team moved from a self-hosted server: there and here change the two servers first, between the waiting move. */
async function moved({ there = async () => {}, here = async () => {}, between = async () => {}, mover = 'alice', by = 'alice', invite = true, mail = true } = {}) {
  const self = selfHosted()
  await there(self)
  const { sky, sent, transfer } = cloudWithMail({ mail })
  await here(sky)
  const { result } = await move(sky, sky[mover], await exportTeam(self, self[by]), { transfer })
  await between(sky)
  const before = await transfer.getMove(sky[mover], result.importId)
  const done = await transfer.confirmMove(sky[mover], result.importId, { invite })
  return { sky, sent, transfer, importId: result.importId, uploaded: result, before, done }
}
// Bob is a second admin there, and here in no team.
const secondAdmin = {
  mover: 'bob', by: 'bob',
  there: async (self) => { self.put({ permissions: [{ _id: 'pb', userId: self.bob, orgId: self.A, claimId: 'admin' }] }) },
  here: (sky) => sky.db.users.updateOne({ _id: sky.bob }, { $unset: { orgId: '' } }),
}
const unconfirmed = async (self, ...names) => { for (const name of names) await self.db.users.updateOne({ _id: self[name] }, { $set: { emails: typedOnly(`${name}@acme.test`) } }) }

test('a second admin moves the team: never the owner\'s place, whether or not the old server had confirmed anybody, and the new team is theirs all the same', async () => {
  for (const nobody of [true, false]) {
    const { sky, sent, transfer, importId, uploaded, before, done } = await moved({ ...secondAdmin, there: async (self) => { await secondAdmin.there(self); await unconfirmed(self, 'bob', ...(nobody ? ['alice'] : [])) } })
    assert.deepEqual(whose(sky), { Roadmap: 'waits for alice@acme.test', Notes: 'waits for bob@acme.test' })
    // said before the yes, by the upload and by the move
    assert.deepEqual(before.yourPlace, uploaded.yourPlace)
    assert.equal(before.yourPlace.place, 'waits')
    assert.match(before.yourPlace.says, /^The old server never confirmed your address bob@acme\.test, so the slates of Bob B wait\./)
    // owner and admin in his own right; the owner's place that waits is no second owner's
    assert.deepEqual([(await sky.db.users.findOne({ _id: sky.bob })).orgId, (await sky.db.users.findOne({ _id: sky.bob })).isOrgOwner], [done.teamId, true])
    assert.deepEqual(rights(sky, sky.bob, done.teamId), ['admin'])
    assert.deepEqual(sky.db.users.docs().filter((user) => user.orgId === done.teamId && user.isOrgOwner).map((user) => user._id), [sky.bob])
    // both are named, his own first; alice hears of it only if her address was confirmed there
    assert.equal(done.seats.mover, null)
    assert.deepEqual(done.seats.waiting, ['You, Bob B (bob@acme.test): the old server never confirmed this address', ...(nobody ? ['Alice A (alice@acme.test): the old server never confirmed this address'] : [])])
    assert.deepEqual(sent.asked.map((row) => row.email), nobody ? [] : ['alice@acme.test'])
    // his way to his own slates: invite his address, accept
    assert.equal((await transfer.inviteMoved(sky.bob, importId, { email: 'bob@acme.test' })).outcome, 'asked')
    await transfer.joinMoved(sky.bob, sent.asked.at(-1).token)
    assert.deepEqual(whose(sky), { Roadmap: 'waits for alice@acme.test', Notes: 'bob' })
    const now = (await transfer.getMove(sky.bob, importId)).seats
    assert.equal(now.waiting.length, nobody ? 1 : 0)
    assert.equal(now.note === null, !nobody)
  }
})

test('every address the mover confirmed here counts, not only the first', async () => {
  const { sky, sent, before, done } = await moved({ ...secondAdmin, here: (sky) => sky.db.users.updateOne({ _id: sky.bob }, { $unset: { orgId: '' }, $set: { emails: [...typedOnly('second@x.test'), ...sure('first@x.test'), ...sure('Bob@Acme.test')] } }) })
  assert.deepEqual(before.yourPlace, { place: 'yours', name: 'Bob B', says: 'Your slates from the old server come to your account.' })
  assert.deepEqual(whose(sky), { Roadmap: 'waits for alice@acme.test', Notes: 'bob' })
  assert.deepEqual([done.seats.mover, sent.asked.map((row) => row.email)], ['Bob B', ['alice@acme.test']])
  assert.ok(rights(sky, sky.bob, done.teamId).includes('admin'))
  // one they only typed here gives them nothing, but the owner's place isn't theirs either: they may well be that person
  const typed = await moved({ mover: 'dana', here: (sky) => sky.db.users.updateOne({ _id: sky.dana }, { $set: { emails: [...sure('dana@acme.test'), ...typedOnly('bob@acme.test')] } }) })
  assert.equal(typed.before.yourPlace.says, "Your address bob@acme.test isn't confirmed here, so the slates of Bob B wait. Once the team is live, invite that address and accept the invitation to get them.")
  assert.deepEqual([typed.before.yourPlace.place, whose(typed.sky)], ['waits', { Roadmap: 'waits for alice@acme.test', Notes: 'bob' }])
})

test('the owner of a server that sends no email, where nobody confirmed an address, still gets her own slates; a mover nobody there knows takes the owner\'s place, and is told before', async () => {
  const own = await moved({ there: (self) => unconfirmed(self, 'alice', 'bob') })
  assert.equal(own.before.yourPlace.place, 'yours')
  assert.deepEqual(whose(own.sky), { Roadmap: 'alice', Notes: 'waits for bob@acme.test' })
  assert.deepEqual(own.done.seats.waiting, ['Bob B (bob@acme.test): the old server never confirmed this address'])
  const stranger = await moved({ mover: 'dana' })
  assert.equal(stranger.before.yourPlace.place, 'owner')
  assert.equal(stranger.before.yourPlace.says, "Nobody in this team has your address, so you take its owner's place: the slates of Alice A come to your account.")
  assert.deepEqual(whose(stranger.sky), { Roadmap: 'dana', Notes: 'bob' })
  assert.equal(stranger.sky.db.users.docs().filter((user) => user.orgId === stranger.sky.D && user.isOrgOwner).length, 1)
})

test('an owner\'s place that waits in the team it joined makes nobody there an owner', async () => {
  // dana, in the file as an ordinary member, moves the team into hers: alice's place waits there
  const { sky, before, done } = await moved({ mover: 'dana', there: async (self) => { self.put({ users: [{ _id: id17('h', 1), orgId: self.A, emails: sure('dana@acme.test'), profile: { firstName: 'Dana', lastName: 'There' } }] }) } })
  assert.deepEqual([before.yourPlace.place, done.seats.mover], ['yours', 'Dana There'])
  assert.deepEqual(whose(sky), { Roadmap: 'waits for alice@acme.test', Notes: 'bob' })
  assert.deepEqual(sky.db.users.docs().filter((user) => user.orgId === sky.D && user.isOrgOwner).map((user) => user._id), [sky.dana])
})

test('who waits is always said: nobody invited, no address, or a file that says nothing about confirming', async () => {
  const quiet = await moved({ mover: 'dana', invite: false, there: async (self) => { await unconfirmed(self, 'bob'); self.put({ users: [{ _id: id17('c', 1), orgId: self.A, emails: sure('carol@acme.test'), profile: { firstName: 'Carol', lastName: 'C' } }, { _id: id17('n', 1), orgId: self.A, emails: [], profile: { firstName: 'Nora', lastName: 'N' } }], permissions: [{ _id: 'pn', userId: id17('n', 1), orgId: self.A, claimId: 'canViewUsers' }] }) } })
  assert.deepEqual(quiet.done.seats.waiting, [
    'Bob B (bob@acme.test): the old server never confirmed this address',
    'Nora N: no email address came along, so nobody can be invited',
    'Carol C (carol@acme.test): not invited yet',
  ])
  assert.match(quiet.done.seats.note, /^Everybody who comes is a member of your team, without the role they had: Bob B \(Custom: See the team list\), Nora N \(Custom: See the team list\)\. You can give roles on the team page\. These places wait, with their slates, until each person accepts an invitation\. Before you invite an address/)
  assert.deepEqual([quiet.sent.enrollments, quiet.sent.asked], [[], []])
  const silent = await moved({ mover: 'dana', between: (sky) => sky.db.users.updateMany({ 'importPlaceholder.email': 'bob@acme.test' }, { $unset: { 'importPlaceholder.emailVerified': '' } }) })
  assert.deepEqual(whose(silent.sky), { Roadmap: 'dana', Notes: 'waits for bob@acme.test' })
  assert.deepEqual(silent.done.invited.unverified, ['bob@acme.test'])
})

test('a server that sends no email joins nobody by itself: the mover gets each invitation\'s link, and only the account with that address can use it', async () => {
  const carol = id17('c', 1)
  const { sky, sent, transfer, importId, done } = await moved({ mail: false, there: async (self) => { self.put({ users: [{ _id: carol, orgId: self.A, emails: sure('carol@acme.test'), profile: { firstName: 'Carol', lastName: 'C' } }] }); await unconfirmed(self, 'bob') } })
  assert.deepEqual(done.seats.waiting, ['Bob B (bob@acme.test): the old server never confirmed this address', "Carol C (carol@acme.test): this server can't send email, so an invitation link has to be handed over"])
  assert.equal(JSON.stringify(done).includes('/team-move/join'), false, 'a confirm answers no link: its answer is kept for a repeat')
  const later = await transfer.inviteMoved(sky.alice, importId)
  assert.deepEqual(later.now.links.map((row) => row.email), ['carol@acme.test'], 'an address nobody confirmed is asked for one by one')
  const { link } = later.now.links[0]
  assert.equal(JSON.stringify([...sky.db.users.docs(), ...sky.db.imports.docs()]).includes(link.split('token=')[1]), false, 'kept by hash only')
  assert.equal((await transfer.inviteMoved(sky.alice, importId)).now.links, undefined, 'the link that was handed over keeps working')
  // asked for by address: a new link, and the one before ends
  const again = await transfer.inviteMoved(sky.alice, importId, { email: 'carol@acme.test' })
  assert.equal(again.outcome, 'link')
  // nobody got an address or a sign-in, so carol signs up as anybody does here; her address is not confirmed by the link
  const seat = sky.db.users.docs().find((user) => user.importPlaceholder?.email === 'carol@acme.test')
  assert.deepEqual([seat.emails, seat.services, sent.enrollments], [[], undefined, []])
  const newCarol = id17('w', 1)
  sky.put({ users: [{ _id: newCarol, emails: typedOnly('Carol@Acme.test'), profile: { firstName: 'Carol', lastName: 'New' } }] })
  const token = (address) => new URL(address).searchParams.get('token')
  await assert.rejects(transfer.joinMoved(sky.bob, token(again.link)), { code: 'invitation_for_another_account' })
  await assert.rejects(transfer.joinMoved(newCarol, token(link)), { code: 'invitation_invalid' })
  await transfer.joinMoved(newCarol, token(again.link))
  const mine = await sky.db.users.findOne({ _id: newCarol })
  assert.deepEqual([mine.orgId, mine.emails], [done.teamId, typedOnly('Carol@Acme.test')])
  // bob has an account here: his link is for that account alone
  const bobs = await transfer.inviteMoved(sky.alice, importId, { email: 'bob@acme.test' })
  await assert.rejects(transfer.joinMoved(newCarol, token(bobs.link)), { code: 'invitation_for_another_account' })
  await sky.db.users.updateOne({ _id: sky.bob }, { $unset: { orgId: '' } })
  await transfer.joinMoved(sky.bob, token(bobs.link))
  assert.deepEqual(whose(sky), { Roadmap: 'alice', Notes: 'bob' })
})

test('two servers that send no email, where every address is only typed: a second admin who moves the team gets his own place by his own link, the owner hers by hers', async () => {
  const { sky, transfer, importId, before, done } = await moved({ ...secondAdmin, mail: false,
    there: async (self) => { await secondAdmin.there(self); await unconfirmed(self, 'alice', 'bob') },
    here: async (sky) => { await sky.db.users.updateOne({ _id: sky.bob }, { $unset: { orgId: '' }, $set: { emails: typedOnly('Bob@acme.test') } }); await sky.db.users.updateOne({ _id: sky.alice }, { $set: { emails: typedOnly('alice@acme.test') } }) } })
  assert.equal(before.yourPlace.place, 'waits')
  assert.deepEqual(whose(sky), { Roadmap: 'waits for alice@acme.test', Notes: 'waits for bob@acme.test' })
  assert.match(done.seats.waiting[0], /^You, Bob B/)
  assert.deepEqual(rights(sky, sky.bob, done.teamId), ['admin'])
  const mine = async (email) => new URL((await transfer.inviteMoved(sky.bob, importId, { email })).link).searchParams.get('token')
  const alices = await mine('alice@acme.test')
  await assert.rejects(transfer.joinMoved(sky.bob, alices), { code: 'invitation_for_another_account' }, 'the mover holds the link, and cannot use it')
  await transfer.joinMoved(sky.bob, await mine('bob@acme.test'))
  await transfer.joinMoved(sky.alice, alices)
  assert.deepEqual(whose(sky), { Roadmap: 'alice', Notes: 'bob' })
})

test('an invitation\'s link is not kept with the answer a repeat of the request gets', async () => {
  const kept = []
  const idempotency = { reserve: async () => ({ state: 'reserved' }), complete: async (_subject, _key, body) => { kept.push(body) }, release: async () => {} }
  const { sky, transfer, importId } = await moved({ mail: false })
  const registry = createAppRegistry({ deps: { teamTransfer: transfer }, idempotency })
  const caller = { kind: 'person', userId: sky.alice, tokenId: null, tokenName: null, scopes: registry.scopes }
  const all = await registry.run(caller, 'teamMove.invite', { importId }, { idempotencyKey: 'key-one-000000001' })
  assert.equal(all.body.now.links.length, 1)
  const one = await registry.run(caller, 'teamMove.invite', { importId, email: 'bob@acme.test' }, { idempotencyKey: 'key-two-000000001' })
  assert.ok(one.body.link)
  assert.equal(kept.length, 2)
  assert.equal(JSON.stringify(kept).includes('/team-move/join'), false)
  assert.deepEqual([kept[1].outcome, kept[1].email], ['link', 'bob@acme.test'])
})

test('invitations later: the mover invites everyone not invited yet; an existing account is asked to join and joins only by accepting, signed in as itself', async () => {
  const self = selfHosted()
  // bob already has an account on Cloud, in no team; carol (in the archive, unverified) is checked later.
  self.put({ users: [{ _id: id17('c', 1), orgId: self.A, emails: [{ address: 'carol@acme.test', verified: false }], profile: { firstName: 'Carol', lastName: 'C' } }] })
  const { sky, sent, transfer } = cloudWithMail()
  // Here bob's Cloud account is in no team (not in dana's, as in the other tests).
  sky.db.users.rows.delete(sky.bob)
  const bobCloud = id17('v', 1)
  sky.put({ users: [{ _id: bobCloud, emails: [{ address: 'Bob@Acme.test', verified: true }], profile: { firstName: 'Bob', lastName: 'Here' } }] })
  const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
  await assert.rejects(transfer.inviteMoved(sky.alice, result.importId), { status: 409, code: 'not_confirmed' })
  const confirmed = await transfer.confirmMove(sky.alice, result.importId)
  assert.deepEqual(confirmed.invited, { sent: 0, needsConsent: [], mailDisabled: 0, unverified: [] })
  assert.deepEqual([sent.enrollments, sent.asked], [[], []], 'nobody hears anything until the mover says so')

  // Later: bob (has an account) is asked to join; carol's address was never verified.
  await assert.rejects(transfer.inviteMoved(sky.dana, result.importId), { status: 404 })
  // only while the mover is in that team and owns it: not from another one, and not once they are a plain member
  const alice = { ...(await sky.db.users.findOne({ _id: sky.alice })) }
  for (const [change, refusal] of [[{ orgId: null, isOrgOwner: false }, { status: 409, code: 'team_changed' }], [{ isOrgOwner: false }, { status: 403, code: 'team_owner_required' }]]) {
    await sky.db.users.updateOne({ _id: sky.alice }, { $set: change })
    await assert.rejects(transfer.inviteMoved(sky.alice, result.importId), refusal)
    await assert.rejects(transfer.inviteMoved(sky.alice, result.importId, { email: 'carol@acme.test' }), refusal)
    await sky.db.users.updateOne({ _id: sky.alice }, { $set: { orgId: alice.orgId, isOrgOwner: alice.isOrgOwner } })
  }
  assert.deepEqual([sent.enrollments, sent.asked], [[], []])
  const later = await transfer.inviteMoved(sky.alice, result.importId)
  assert.deepEqual(later.invited, { sent: 0, needsConsent: [], mailDisabled: 0, unverified: ['carol@acme.test'], asked: ['bob@acme.test'] })
  assert.deepEqual(sent.asked.map((row) => [row.email, row.account]), [['bob@acme.test', bobCloud]])
  const bobSeat = sky.db.users.docs().find((user) => user.importPlaceholder?.email === 'bob@acme.test')
  assert.deepEqual(bobSeat.emails, [], 'the placeholder never gets the address an account already has')
  assert.equal(JSON.stringify(bobSeat).includes(sent.asked[0].token), false, 'the token is kept by hash only')
  // Asking again sends nothing new.
  assert.equal((await transfer.inviteMoved(sky.alice, result.importId)).now.asked, undefined)
  assert.equal(sent.asked.length, 1)

  // Not bob, a guest, or a bad token: refused, nothing changes.
  const { token } = sent.asked[0]
  await assert.rejects(transfer.joinMoved(sky.erin, token), { status: 403, code: 'invitation_for_another_account' })
  await assert.rejects(transfer.joinMoved(sky.guest, token), { status: 403 })
  await assert.rejects(transfer.joinMoved(bobCloud, 'x'.repeat(43)), { status: 404, code: 'invitation_invalid' })
  assert.equal((await sky.db.users.findOne({ _id: bobCloud })).orgId, undefined)

  // a name from when bob was in the team before, and one the moved team gives him (its seat's)
  await sky.db.slateAccess.insertOne({ _id: 'moved-name', slateId: 'x', type: 'private', userId: bobSeat._id, slateAccessPermissionId: 'EDIT', teamImportId: result.importId })
  sky.joined.length = 0
  // bob accepts: he joins the team with his roles, and his slate and comment are his.
  const joined = await transfer.joinMoved(bobCloud, token)
  assert.deepEqual([joined.teamId, joined.teamName], [confirmed.teamId, 'Acme'])
  assert.equal((await sky.db.users.findOne({ _id: bobCloud })).orgId, confirmed.teamId)
  assert.deepEqual(sky.joined, [{ userId: bobCloud, orgId: confirmed.teamId, names: 0 }], 'old names end before the seat is his')
  assert.equal((await sky.db.slateAccess.findOne({ _id: 'moved-name' })).userId, bobCloud, 'and the seat\'s names are his')
  assert.equal(sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, bobCloud)
  assert.equal(sky.db.comments.docs()[0].createdByUserId, bobCloud)
  assert.deepEqual(sky.db.permissions.docs().filter((row) => row.userId === bobCloud).map((row) => row.claimId), ['canViewUsers'])
  assert.equal(sky.db.users.docs().some((user) => user._id === bobSeat._id), false, 'the placeholder is gone')
  await assert.rejects(transfer.joinMoved(bobCloud, token), { code: 'invitation_invalid' }, 'used once')
  const record = await transfer.getMove(sky.alice, result.importId)
  assert.deepEqual([record.invited.asked, record.invited.joined], [[], ['bob@acme.test']])

  // carol, once the mover checked her address: an enrollment to claim her placeholder.
  const one = await transfer.inviteMoved(sky.alice, result.importId, { email: 'carol@acme.test' })
  assert.equal(one.outcome, 'sent')
  assert.deepEqual(sent.enrollments, ['carol@acme.test'])
})

// Someone who claimed the account a move made for them owns it, whatever address they have later.
test('two people of the old team with one address: it gets one invitation at a time, and the work of both', async () => {
  const self = selfHosted()
  const twin = id17('b', 2)
  self.put({ users: [{ _id: twin, orgId: self.A, emails: [{ address: 'BOB@acme.test', verified: true }], profile: { firstName: 'Bob', lastName: 'Again' } }] })
  await self.db.slates.updateOne({ 'options.name': 'Roadmap' }, { $set: { userId: twin } })
  const { sky, sent, transfer } = cloudWithMail()
  await sky.db.users.updateOne({ _id: sky.bob }, { $set: { orgId: null } })
  withoutAlice(sky)
  const { result } = await move(sky, sky.dana, await exportTeam(self, self.alice), { transfer })
  const confirmed = await transfer.confirmMove(sky.dana, result.importId, { invite: true })
  assert.deepEqual([confirmed.invited.asked, sent.asked.length], [['bob@acme.test'], 1])
  assert.deepEqual([(await transfer.inviteMoved(sky.dana, result.importId)).now.asked, sent.asked.length], [undefined, 1])
  await transfer.joinMoved(sky.bob, sent.asked[0].token)
  // the first is accepted: now the other can be
  assert.deepEqual((await transfer.inviteMoved(sky.dana, result.importId)).now.asked, ['bob@acme.test'])
  await transfer.joinMoved(sky.bob, sent.asked[1].token)
  assert.deepEqual(sky.db.slates.docs().filter((slate) => slate.userId === sky.bob).map((slate) => slate.options.name).sort(), ['Notes', 'Roadmap'])
})

// Two people of the old team with bob's address, in this order: Bob, whose slate is Notes, and Again, whose slate is Roadmap.
async function twoWithOneAddress({ first = {}, now } = {}) {
  const self = selfHosted()
  const twin = id17('b', 2)
  self.put({ users: [{ _id: twin, orgId: self.A, emails: [{ address: 'BOB@acme.test', verified: true }], profile: { firstName: 'Bob', lastName: 'Again' } }] })
  if (Object.keys(first).length) await self.db.users.updateOne({ _id: self.bob }, { $set: first })
  await self.db.slates.updateOne({ 'options.name': 'Roadmap' }, { $set: { userId: twin } })
  const { sky, sent, transfer } = cloudWithMail({ now })
  withoutAlice(sky)
  const { result } = await move(sky, sky.dana, await exportTeam(self, self.alice), { transfer })
  const slatesOf = (userId) => sky.db.slates.docs().filter((slate) => slate.userId === userId).map((slate) => slate.options.name).sort()
  return { sky, sent, transfer, importId: result.importId, slatesOf }
}

test('two people of the old team with one address and no account here: the second is invited once the first has a new account', async () => {
  for (const byAddress of [false, true]) {
    const { sky, sent, transfer, importId, slatesOf } = await twoWithOneAddress()
    sky.db.users.rows.delete(sky.bob)
    const again = () => transfer.inviteMoved(sky.dana, importId, byAddress ? { email: 'bob@acme.test' } : {})
    const confirmed = await transfer.confirmMove(sky.dana, importId, { invite: true })
    assert.deepEqual([confirmed.invited.sent, confirmed.invited.needsConsent, sent.enrollments, sent.asked], [1, [], ['bob@acme.test'], []])
    // the first has not opened the email yet: no second one
    const waiting = await again()
    if (byAddress) assert.equal(waiting.outcome, 'already_invited')
    else assert.deepEqual(waiting.now, { sent: 0, needsConsent: [], mailDisabled: 0, unverified: [] })
    assert.deepEqual([sent.enrollments.length, sent.asked.length], [1, 0])
    // opening it and choosing a password confirms the address
    const claimed = sky.db.users.docs().find((user) => user.emails?.[0]?.address === 'bob@acme.test')
    await sky.db.users.updateOne({ _id: claimed._id }, { $set: { emails: [{ address: 'bob@acme.test', verified: true }] } })
    assert.deepEqual(slatesOf(claimed._id), ['Notes'])
    const then = await again()
    assert.deepEqual(byAddress ? then.outcome : then.now.asked, byAddress ? 'asked' : ['bob@acme.test'])
    assert.deepEqual(sent.asked.map((row) => row.account), [claimed._id])
    // again one at a time
    await again()
    assert.deepEqual([sent.enrollments.length, sent.asked.length], [1, 1])
    await transfer.joinMoved(claimed._id, sent.asked[0].token)
    assert.deepEqual(slatesOf(claimed._id), ['Notes', 'Roadmap'])
    // nobody is left to invite
    const last = await again()
    if (byAddress) assert.equal(last.outcome, 'already_invited')
    assert.equal(sent.asked.length, 1)
  }
})

test('two people of the old team with one address: an invitation that ran out does not hold back the other person', async () => {
  let at = Date.now()
  const { sky, sent, transfer, importId, slatesOf } = await twoWithOneAddress({ first: { emails: [{ address: 'bob@acme.test', verified: false }] }, now: () => at })
  // (in no team here: a member with the address would have the second one's place at the confirm)
  await sky.db.users.updateOne({ _id: sky.bob }, { $set: { orgId: null } })
  await transfer.confirmMove(sky.dana, importId)
  // Bob never confirmed the address on the old server; the mover checked it and invites it
  assert.equal((await transfer.inviteMoved(sky.dana, importId, { email: 'bob@acme.test' })).outcome, 'asked')
  assert.equal((await transfer.inviteMoved(sky.dana, importId)).now.asked, undefined)
  at += 15 * 86400000
  assert.deepEqual((await transfer.inviteMoved(sky.dana, importId)).now.asked, ['bob@acme.test'])
  assert.equal((await transfer.inviteMoved(sky.dana, importId, { email: 'bob@acme.test' })).outcome, 'already_invited')
  await transfer.joinMoved(sky.bob, sent.asked[1].token)
  assert.deepEqual(slatesOf(sky.bob), ['Roadmap'])
  // then the first can be asked again
  assert.equal((await transfer.inviteMoved(sky.dana, importId, { email: 'bob@acme.test' })).outcome, 'asked')
  await transfer.joinMoved(sky.bob, sent.asked[2].token)
  assert.deepEqual(slatesOf(sky.bob), ['Notes', 'Roadmap'])
})

async function movedBob({ joining, intoTeam } = {}) {
  const self = selfHosted()
  const { sky, sent, transfer: usual } = cloudWithMail()
  let transfer = usual
  if (joining || intoTeam) {
    const invite = createPlaceholderInvite({
      users: sky.db.users,
      mailAvailable: () => true,
      sendEnrollment: async (userId, email) => sent.enrollments.push(email),
      askToJoin: async ({ email, token, account }) => sent.asked.push({ email, token, account: account._id }),
    })
    transfer = sky.transfer({ importer: sky.importer({ invite, hashToken: hashJoinToken, ...(joining && { joining: (...args) => joining(sky, ...args) }), ...(intoTeam && { intoTeam }) }) })
  }
  sky.db.users.rows.delete(sky.bob)
  const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
  await transfer.confirmMove(sky.alice, result.importId)
  const seat = sky.db.users.docs().find((user) => user.importPlaceholder?.email === 'bob@acme.test')
  // another account here that has bob's old address
  const other = id17('w', 1)
  const newAccount = () => sky.put({ users: [{ _id: other, emails: [{ address: 'bob@acme.test', verified: true }], profile: { firstName: 'Someone', lastName: 'Else' } }] })
  const everything = () => JSON.stringify(['users', 'slates', 'snapshots', 'presentations', 'slateAccess', 'comments', 'permissions', 'libraryItems'].map((name) => sky.db[name].docs()))
  return { sky, sent, transfer, importId: result.importId, seat, other, newAccount, everything }
}

test('someone who claimed their account keeps it and their slates when their old address becomes someone else\'s and the mover invites the rest', async () => {
  const { sky, sent, transfer, importId, seat, newAccount, everything } = await movedBob()
  await transfer.inviteMoved(sky.alice, importId)
  assert.deepEqual(sent.enrollments, ['bob@acme.test'])
  await sky.db.users.updateOne({ _id: seat._id }, { $set: { emails: [{ address: 'bob@new.test', verified: true }], 'services.password': { bcrypt: 'his own' } } })
  newAccount()
  const before = everything()
  const again = await transfer.inviteMoved(sky.alice, importId)
  assert.deepEqual(again.now, { sent: 0, needsConsent: [], mailDisabled: 0, unverified: [] })
  assert.equal((await transfer.inviteMoved(sky.alice, importId, { email: 'bob@acme.test' })).outcome, 'already_invited')
  assert.deepEqual(sent.asked, [], 'nobody is asked to take their place')
  assert.equal(everything(), before)
})

test('an invitation to join never takes a place that is an account of its own by now, and nothing changes', async () => {
  const ways = {
    'an address confirmed': { emails: [{ address: 'bob@new.test', verified: true }] },
    'a password, the new address not confirmed yet': { emails: [{ address: 'bob@new.test', verified: false }], 'services.password': { bcrypt: 'his own' } },
    'a newer password': { 'services.password': { argon2: 'his own' } },
    'Google': { 'services.google': { id: 'g1' } },
    'a company sign-in': { 'services.sso': { sub: 's1' } },
    'an open session': { 'services.resume': { loginTokens: [{ hashedToken: 't1' }] } },
  }
  for (const [way, own] of Object.entries(ways)) {
    const { sky, sent, transfer, importId, seat, other, newAccount, everything } = await movedBob()
    newAccount()
    await transfer.inviteMoved(sky.alice, importId)
    await sky.db.users.updateOne({ _id: seat._id }, { $set: own })
    const before = everything()
    await assert.rejects(transfer.joinMoved(other, sent.asked[0].token), { status: 409, code: 'seat_in_use', message: /^Nothing was changed/ }, way)
    assert.equal(everything(), before, way)
    assert.deepEqual(sky.joined, [], `${way}: refused before the other person starts to join`)
  }
})

test('handing over a place looks once more itself: one claimed in the meantime stays, however it was claimed', async () => {
  const claims = {
    'an address and a password': { emails: [{ address: 'bob@new.test', verified: true }], 'services.password': { bcrypt: 'his own' } },
    'Google': { 'services.google': { id: 'g1' } },
    'an open session': { 'services.resume': { loginTokens: [{ hashedToken: 't1' }] } },
    'an address alone': { emails: [{ address: 'bob@new.test', verified: true }] },
  }
  // the accept looks for a slate of its own twice, each time right after it read the account: when it starts, and when it takes the place
  for (const look of [1, 2]) for (const [way, own] of Object.entries(claims)) {
    const { sky, sent, transfer, importId, seat, other, newAccount, everything } = await movedBob()
    newAccount()
    await transfer.inviteMoved(sky.alice, importId)
    const { findOne } = sky.db.slates
    let looks = 0
    let before
    sky.db.slates.findOne = async (...args) => {
      if (++looks === look) { await sky.db.users.updateOne({ _id: seat._id }, { $set: own }); before = everything() }
      return findOne(...args)
    }
    await assert.rejects(transfer.joinMoved(other, sent.asked[0].token), { status: 409, code: 'seat_in_use' }, `${way}, look ${look}`)
    assert.ok(before, `${way}, look ${look}: claimed in between`)
    assert.equal(everything(), before, `${way}, look ${look}`)
    assert.deepEqual(sky.joined, [], 'the other person never starts to join')
  }
})

test('one invitation accepted twice at once: the second is told to reload, and the person has the place with its role; one that stopped halfway can be accepted again', async () => {
  let second
  const { sky, sent, transfer, importId, seat, other, newAccount } = await movedBob({
    joining: async () => { if (!second) { second = 'asked'; second = await transfer.joinMoved(other, sent.asked[0].token).then(() => 'done', (error) => error.code) } },
  })
  newAccount()
  await transfer.inviteMoved(sky.alice, importId)
  const { token } = sent.asked[0]
  await transfer.joinMoved(other, token)
  assert.equal(second, 'seat_being_taken')
  const theirs = () => [sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, sky.db.permissions.docs().filter((row) => row.userId === other).map((row) => row.claimId)]
  assert.deepEqual(theirs(), [other, ['canViewUsers']])
  assert.equal(await sky.db.users.findOne({ _id: seat._id }), null)
  await assert.rejects(transfer.joinMoved(other, token), { status: 404, code: 'invitation_invalid' })

  const half = await movedBob({ joining: async () => { if (!half.stopped) { half.stopped = true; throw new Error('stopped') } } })
  half.newAccount()
  await half.transfer.inviteMoved(half.sky.alice, half.importId)
  const again = () => half.transfer.joinMoved(half.other, half.sent.asked[0].token)
  await assert.rejects(again(), /stopped/)
  await assert.rejects(again(), { code: 'seat_being_taken' })
  await half.sky.db.users.updateOne({ _id: half.seat._id }, { $set: { 'importPlaceholder.takenAt': new Date(Date.now() - 61_000) } })
  await again()
  assert.equal(half.sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, half.other)
})

test('joining a team by an invitation ends the names from before first: they are not in it yet, and nothing of the place is theirs', async () => {
  const asked = []
  const { sky, sent, transfer, importId, seat, other, newAccount } = await movedBob({
    joining: async (server, userId, team) => asked.push([userId, team, (await server.db.users.findOne({ _id: userId })).orgId ?? null, server.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId]),
  })
  newAccount()
  await transfer.inviteMoved(sky.alice, importId)
  await transfer.joinMoved(other, sent.asked[0].token)
  assert.deepEqual(asked, [[other, seat.orgId, null, seat._id]])
  assert.equal((await sky.db.users.findOne({ _id: other })).orgId, seat.orgId)
})

test('accepting an invitation, refused or stopped at the membership: not in the team, and accepting again gives the whole place', async () => {
  const stops = {
    // the look before the seat is held says yes, the membership no: the deletion began in between
    refused: [() => null, { status: 409, code: 'team_deleting' }],
    stopped: [() => { throw new Error('the server went away') }, /went away/],
  }
  for (const [how, [answer, error]] of Object.entries(stops)) {
    let asked = 0
    const { sky, sent, transfer, importId, seat, other, newAccount } = await movedBob({ intoTeam: async (_orgId, join) => ((asked += 1) === 2 ? answer() : join()) })
    newAccount()
    await transfer.inviteMoved(sky.alice, importId)
    const accept = () => transfer.joinMoved(other, sent.asked[0].token)
    await assert.rejects(accept(), error, how)
    assert.equal(asked, 2, how)
    assert.equal((await sky.db.users.findOne({ _id: other })).orgId ?? null, null, `${how}: the page still says they are in no team`)
    assert.ok(await sky.db.users.findOne({ _id: seat._id }), `${how}: the place is still there`)
    await sky.db.users.updateOne({ _id: seat._id }, { $set: { 'importPlaceholder.takenAt': new Date(Date.now() - 61_000) } })
    await accept()
    assert.equal((await sky.db.users.findOne({ _id: other })).orgId, seat.orgId, how)
    assert.equal(sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, other, how)
    assert.deepEqual(sky.db.permissions.docs().filter((row) => row.userId === other).map((row) => row.claimId), ['canViewUsers'], `${how}: its roles too`)
    assert.equal(await sky.db.users.findOne({ _id: seat._id }), null, how)
  }
})

test('a place that owns a slate the move did not bring is not handed over', async () => {
  const { sky, sent, transfer, importId, seat, other, newAccount, everything } = await movedBob()
  newAccount()
  await transfer.inviteMoved(sky.alice, importId)
  await sky.db.slates.insertOne({ _id: 'laterSlate', shareId: 'later00001', userId: seat._id, orgId: seat.orgId, options: { name: 'Made later' }, nodes: [] })
  const before = everything()
  await assert.rejects(transfer.joinMoved(other, sent.asked[0].token), { status: 409, code: 'seat_in_use' })
  assert.equal(everything(), before)
})

test('a place nobody claimed is handed over as before, also when an enrollment email went out for it', async () => {
  for (const enrolled of [false, true]) {
    const { sky, sent, transfer, importId, seat, other, newAccount } = await movedBob()
    newAccount()
    await transfer.inviteMoved(sky.alice, importId)
    if (enrolled) await sky.db.users.updateOne({ _id: seat._id }, { $set: { emails: [{ address: 'bob@acme.test', verified: false }], 'services.password': { enroll: { token: 'e1' } } } })
    await transfer.joinMoved(other, sent.asked[0].token)
    assert.equal(await sky.db.users.findOne({ _id: seat._id }), null)
    assert.equal(sky.db.slates.docs().find((slate) => slate.options.name === 'Notes').userId, other)
  }
})

test('an existing account in another team is asked, but cannot join until it leaves that team', async () => {
  const self = selfHosted()
  const { sky, sent, transfer } = cloudWithMail()
  // erin is in dana's team on Cloud and appears in the archive with her verified address.
  self.put({ users: [{ _id: id17('r', 1), orgId: self.A, emails: [{ address: 'erin@acme.test', verified: true }], profile: { firstName: 'Erin', lastName: 'Self' } }] })
  const { result } = await move(sky, sky.alice, await exportTeam(self, self.alice), { transfer })
  const confirmed = await transfer.confirmMove(sky.alice, result.importId, { invite: true })
  // bob and erin both have Cloud accounts in dana's team: both are asked, nobody gets an enrollment.
  assert.deepEqual(confirmed.invited, { sent: 0, needsConsent: [], mailDisabled: 0, unverified: [], asked: ['bob@acme.test', 'erin@acme.test'] })
  assert.deepEqual(sent.enrollments, [])
  const { token } = sent.asked.find((row) => row.email === 'erin@acme.test')
  await assert.rejects(transfer.joinMoved(sky.erin, token), { status: 409, code: 'in_another_team' })
  assert.equal((await sky.db.users.findOne({ _id: sky.erin })).orgId, sky.D)
  assert.ok(sky.db.users.docs().some((user) => user.importPlaceholder?.email === 'erin@acme.test'), 'her seat waits')
})

test('the move invite and join actions: invite needs team:move and the person\'s yes; join is for a signed-in person only', async () => {
  const { sky, transfer } = cloudWithMail()
  const registry = createAppRegistry({ deps: { teamTransfer: transfer } })
  const invite = registry.get('teamMove.invite')
  assert.deepEqual([invite.scope, invite.confirm, invite.mounts.http.path], ['team:move', true, '/team/moves/{importId}/invite'])
  const join = registry.get('teamMove.join')
  assert.deepEqual([join.principals, Boolean(join.mounts.http), join.mounts.ddp], [['person'], false, true])
  const agent = { kind: 'agent', userId: sky.alice, tokenId: 't', tokenName: 'CLI', scopes: ['team:move'] }
  await assert.rejects(registry.run(agent, 'teamMove.join', { token: 'x'.repeat(43) }), { code: 'session_required' })
})

test('a move sign-in\'s token reaches the move actions and nothing else', async () => {
  const sky = cloud()
  const registry = createAppRegistry({ deps: { teamTransfer: sky.transfer() } })
  const { principalFromToken } = await import('../web/app/server/actions/principal.mjs')
  const { MOVE_ACTIONS } = await import('../web/app/server/oauth/device.mjs')
  const resource = 'https://app.slatebox.test/api/v1/team/moves'
  const principal = principalFromToken({ token: { _id: 'tok', userId: sky.alice, orgId: null, kind: 'oauth', resource, scopes: ['team:export', 'team:move'], name: 'Slatebox installer' } }, { audiences: { [resource]: MOVE_ACTIONS } })
  assert.deepEqual(principal.onlyActions, [...MOVE_ACTIONS])
  assert.equal((await registry.run(principal, 'teamMove.start', {})).body.into, 'new_team')
  await assert.rejects(registry.run(principal, 'slates.list', {}), { status: 403, code: 'token_not_for_this' })
  await assert.rejects(registry.run(principal, 'teamImports.list', {}), { status: 403, code: 'token_not_for_this' })
  // A personal token is not narrowed.
  assert.equal(principalFromToken({ token: { _id: 't2', userId: sky.alice, scopes: ['team:move'] } }, { audiences: { [resource]: MOVE_ACTIONS } }).onlyActions, undefined)
  // Every action a move sign-in names exists, and each needs team:export or team:move (or none).
  for (const id of MOVE_ACTIONS) assert.ok(['team:export', 'team:move'].includes(registry.get(id).scope), id)
})

test('format: a newer server takes an older archive (no library section), and an archive with a section it does not know says to update this server', async () => {
  const self = selfHosted()
  const sky = cloud()
  async function* only(records, keep) {
    for await (const record of records) if (keep(record)) yield record
  }
  async function* plus(records, extra) {
    for await (const record of records) yield record
    yield extra
  }
  const archive = (records) => collect(writeArchive(records, { head: { createdAt: '2026-11-01T00:00:00Z', source: { instance: self.origin, name: 'self', team: 'Acme' }, encrypted: false } }))
  // An archive as a server before the library section wrote it: it imports, with no library items.
  const older = await archive(only(self.exporter.records(self.A, { skipped: [] }), (record) => record.s !== 'library'))
  const { result, transfer } = await move(sky, sky.alice, older)
  assert.equal(result.state, 'pending')
  assert.deepEqual(result.report.library, [])
  const done = await transfer.confirmMove(sky.alice, result.importId)
  assert.deepEqual(done.library, { submitted: 0 })
  assert.equal(sky.db.slates.docs().filter((slate) => slate.orgId === done.teamId).length, 2)
  // One from a newer server, with a section this server does not know yet: refused, nothing written.
  const fresh = cloud()
  const newer = await archive(plus(self.exporter.records(self.A, { skipped: [] }), { t: 'doc', s: 'tomorrow', d: { _id: 'x' } }))
  await assert.rejects(move(fresh, fresh.alice, newer), { code: 'section_unknown', message: /Update this server to the latest Slatebox, then import it again/ })
  assert.equal(fresh.db.slates.docs().length, 0)
})

test('a team that came with two owners: the mover who is one of them gets their own place, whichever stands first', async () => {
  const { moverSeats } = await import('../web/app/server/team-export/seats.mjs')
  const owner = (name, emailVerified) => ({ _id: name, profile: { firstName: name }, isOrgOwner: true, importPlaceholder: { importId: 'i1', email: name + '@acme.test', emailVerified } })
  const rows = [owner('ann', true), owner('bea', false)]
  for (const order of [rows, [...rows].reverse()]) {
    const { place, seats } = moverSeats(order, [{ address: 'bea@acme.test', verified: false }])
    assert.deepEqual([place, seats.map((row) => row._id)], ['yours', ['bea']])
  }
})
