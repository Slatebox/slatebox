// What a slate's maker typed or gave the agent (makers-words.mjs), for every kind of reader: a marker sentence is in all
// of it, and only the owner and someone who may edit are sent it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { makeExecWorld } from './exec-test-world.mjs'
import { MAKERS_WORDS, openAnswerFor, saysMakersWords, slateForReader, withoutMakersWords } from '../web/app/imports/api/common/makers-words.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { drawnSlate } from '../web/app/server/actions/slate-view.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { contentHash, snapshotSlate } from '../web/app/server/library/snapshot.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { readStepSlate } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { canonicalSlate, sha256Hex } from '../web/app/server/attestations/canonical.mjs'
import { chainOf, createAttestations, LIST_READS_BYTES, recordHash, verifyRecords } from '../web/app/server/attestations/core.mjs'
import { verifyPage } from '../web/app/server/attestations/verify-page.mjs'
import { readZip, writeZip } from '../web/app/server/diagram-import/zip.mjs'
import { createSlateVersions } from '../web/app/server/slate-versions/core.mjs'
import { createEmptiedKeeper } from '../web/app/server/slate-versions/emptied.mjs'
import { createAttestationStore } from '../web/app/server/attestations/store.mjs'

const MARK = 'only my own agent may know we close the Oslo office'
const ABOVE = 'theslateabove'
const words = () => ({
  startTalk: { v: 1, state: 'built', brief: MARK, plan: { boards: [MARK] }, drawBrief: MARK },
  creationBrief: MARK, briefSource: MARK, templatePrompt: MARK, welcomeAid: MARK,
  uploadedFiles: [{ name: `${MARK}.pdf`, text: MARK }],
  boardSource: { main: { from: 'tool', name: 'GitHub', scopes: [{ key: MARK, label: MARK }] } },
  ai: { aid: 'a1', functions: [MARK], isConversation: { id: 'c1', active: true, dormant: false, uploadedDocs: [{ text: MARK }], intentionInitialData: { topic: MARK } } },
})
const made = (extra = {}) => ({
  _id: 'slate-9', shareId: 'words', userId: 'owner', revision: 4, lastSaved: 1000,
  options: { id: 'slate-9', name: 'Plan', description: '', containerStyle: {}, isPublic: true, ...words(), up: { shareId: ABOVE }, level: 'Containers',
    styleOriginal: { v: 1, nodes: [{ options: { id: 'gone', text: 'a note deleted since' } }] } },
  nodes: [{ options: { id: 'n1', text: 'A note', xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }],
  ...extra,
})
const says = (value) => JSON.stringify(value ?? null).includes(MARK)

// reader, and whether they may have the words
const READERS = [['stranger', false], ['viewer', false], ['commenter', false], ['editor', true], ['owner', true]]
const GRANTS = [['viewer', 'READ'], ['commenter', 'COMMENT'], ['editor', 'EDIT']]
  .map(([userId, role]) => ({ _id: `g-${userId}`, slateId: 'slate-9', type: 'public', userId, slateAccessPermissionId: role }))

function world(t, options) {
  const w = makeExecWorld({ grants: GRANTS, ...options })
  t.after(() => w.close())
  for (const [_id] of READERS) if (_id !== 'owner') w.users.docs.push({ _id, emails: [{ address: `${_id}@example.test` }] })
  w.slates.push(made())
  return w
}

const openFor = (row) => async (userId) => {
  const opened = await openSlateRole({
    findSlate: async () => structuredClone(row), findGrant: async () => null, isTeamAdmin: async () => false,
    listGrants: async () => structuredClone(GRANTS),
  }, row.shareId, userId ? { _id: userId } : null)
  return openAnswerFor({ accessLevel: opened.accessLevel, slateBase: opened.slate }, userId)
}

test('opening a slate: the words are for its owner and its editors, the talk itself for its owner alone', async () => {
  const open = openFor(made())
  for (const [reader, may] of [[null, false], ...READERS]) {
    const { slateBase } = await open(reader)
    assert.equal(says(slateBase), may, `${reader}`)
    assert.equal(slateBase.options.name, 'Plan')
    assert.equal(slateBase.nodes.length, 1)
    assert.equal(JSON.stringify(slateBase).includes(ABOVE), reader === 'owner', `${reader}: the slate above`)
    assert.equal(JSON.stringify(slateBase).includes('deleted since'), may, `${reader}: notes deleted since`)
  }
  const { slateBase: editors } = await open('editor')
  assert.deepEqual(editors.options.startTalk, { v: 1, state: 'built' }, 'what the page reads of someone else’s talk')
  assert.equal(editors.options.boardSource, undefined, 'whose organizations a tool was read for is the owner’s alone')
  assert.equal(editors.options.creationBrief, MARK)
  const { slateBase: viewers } = await open('viewer')
  assert.deepEqual(viewers.options.ai, { aid: 'a1', isConversation: { id: 'c1', active: true, dormant: false } })
  assert.equal(viewers.options.startTalk, undefined)
})

test('a list: only the person’s own slates carry them', () => {
  const answer = openAnswerFor({ slates: [made(), made({ _id: 'mine', userId: 'viewer' })], counts: { total: 2 } }, 'viewer')
  assert.deepEqual(answer.slates.map(says), [false, true])
  assert.deepEqual(answer.counts, { total: 2 })
  for (const same of [null, { exists: false, id: 'x' }, { inTrash: true, shareId: 's', name: 'n' }]) assert.equal(openAnswerFor(same, 'viewer'), same)
})

test('an agent reads and shows what its person may have: the brief is null for someone who may not edit', async (t) => {
  const w = world(t)
  for (const [reader, may] of READERS) {
    const agent = await w.principalFor(undefined, reader)
    for (const input of [{ shareId: 'words' }, { shareId: 'words', include: 'full' }, { shareId: 'words', drawn: true }]) {
      const { body } = await w.registry.run(agent, 'slates.get', input)
      assert.equal(says(body), may, `${reader} ${input.include ?? ''}`)
      assert.equal(body.brief, may ? MARK : null)
      assert.equal(JSON.stringify(body).includes(ABOVE), false)
    }
  }
  const visitor = await w.registry.run({ kind: 'visitor', userId: null, scopes: [] }, 'slates.get', { shareId: 'words' })
  assert.equal(says(visitor.body), false)
  assert.equal(visitor.body.brief, null)
})

test('a picture and a presentation’s step hold none of it, whoever asks', async () => {
  assert.equal(says(slateViewModel(drawnSlate(made()))), false)
  for (const learn of [undefined, { compiled: true }]) {
    const row = made()
    if (learn) row.options.learn = learn
    const step = await readStepSlate({ findSlate: async () => row, canRead: () => true }, { userId: 'viewer', shareId: 'words' })
    assert.equal(says(step), false)
  }
})

test('a copy and a library version hold none of it, the owner’s own copy included', () => {
  for (const _id of ['viewer', 'editor', 'owner']) {
    const copy = copyDocument(made(), { id: 'c', shareId: 'copy', user: { _id }, now: 1 })
    assert.equal(says(copy), false, _id)
    assert.equal(JSON.stringify(copy).includes(ABOVE), false)
    assert.equal(copy.options.name, 'Plan')
  }
  const version = snapshotSlate(made())
  assert.equal(says(version), false)
  assert.equal(JSON.stringify(version).includes(ABOVE), false)
})

test('a library version is read, previewed and copied without the words, and stays as stored', async (t) => {
  const w = world(t)
  await w.libraryReady
  const person = (userId) => principalFromUser(w.users.docs.find((user) => user._id === userId), API_TOKEN_SCOPES)
  const run = async (who, id, input) => (await w.registry.run(who, id, input)).body
  const { shareId } = await run(person('owner'), 'library.branch', { itemId: 'retro' })
  const draft = await run(person('owner'), 'library.saveDraft', { shareId, title: 'Our plan', summary: 'A plan to copy' })
  await run(person('owner'), 'library.submit', { kind: 'component', itemId: draft.itemId })
  await run(person('admin'), 'library.review.open', { itemId: draft.itemId })
  await run(person('admin'), 'library.review.approve', { itemId: draft.itemId })
  // the item as a slate whose version holds the words
  const item = w.library.items.docs.find((row) => row._id === draft.itemId)
  const stored = w.library.versions.docs.find((row) => row.itemId === item._id && row.n === item.publishedVersion)
  item.kind = 'slate'
  const { options, nodes } = made()
  stored.content = { kind: 'slate', slate: { options: { ...options, isPublic: undefined, styleOriginal: undefined }, nodes } }
  stored.contentHash = contentHash(stored.content)
  const before = structuredClone(stored)

  const visitor = { kind: 'visitor', userId: null, scopes: [] }
  for (const who of [visitor, person('viewer'), person('owner'), person('admin'), await w.principalFor(undefined, 'viewer')]) {
    const seen = await run(who, 'library.get', { itemId: item._id })
    assert.equal(seen.version.content.slate.nodes.length, 1)
    assert.equal(says(seen), false, `${who.kind} ${who.userId}`)
    assert.equal(JSON.stringify(seen).includes(ABOVE), false)
  }
  const used = await run(person('viewer'), 'library.fork', { itemId: item._id })
  const copy = w.slates.find((row) => row.shareId === used.shareId)
  assert.ok(copy, 'the copy was made')
  assert.equal(says(copy), false)
  // another server's library reads it as a package
  const reached = await w.library.library.package(visitor, { itemId: item._id })
  assert.equal(reached.content.slate.nodes.length, 1)
  assert.equal(says(reached), false)
  assert.equal(JSON.stringify(reached).includes(ABOVE), false)
  assert.deepEqual(stored, before, 'the stored version, and the hash of it, are as they were')
})

test('an approved template keeps its prompt for whoever starts from it, and nothing else of its maker’s', () => {
  const template = (extra) => made({ options: { ...made().options, templatePrompt: 'Weigh both sides.', ...extra } })
  const open = (row) => openAnswerFor({ accessLevel: 'READ', slateBase: row }, 'viewer').slateBase
  const seen = open(template({ isTemplate: true, templateApproved: true }))
  assert.equal(seen.options.templatePrompt, 'Weigh both sides.')
  assert.equal(says(seen), false)
  for (const extra of [{}, { isTemplate: true }, { templateApproved: true }]) assert.equal(open(template(extra)).options.templatePrompt, undefined)
})

test('a save never puts the state a reader was sent over the maker’s own documents and answers', async () => {
  const row = made()
  const save = async (options, patched) => {
    let set
    const slate = { shareId: 'words', options: { id: row._id, ...options }, nodes: row.nodes }
    await saveNativeSlate({
      slates: { findOne: async () => structuredClone(row) },
      saveCore: { save: async ({ build }) => { set = (await build(structuredClone(row))).set } },
      access: { find: () => ({ toArray: async () => [] }) }, guestViews: { findOne: async () => null },
      isTeamAdmin: async () => false, denied: () => new Error('denied'), now: 1,
    }, { _id: 'owner' }, { slate, ...(patched && { patch: { v: 1, changed: [], added: [], removed: [], order: null, options } }) })
    return set
  }
  const readers = openAnswerFor({ accessLevel: 'READ', slateBase: made() }, 'viewer').slateBase.options.ai
  for (const patched of [false, true]) {
    const set = await save({ ai: readers, name: 'Renamed' }, patched)
    assert.equal('options.ai' in set, false, `patch: ${patched}`)
    assert.equal(set['options.name'], 'Renamed')
    // a conversation the page itself started or changed is saved as before
    for (const ai of [{ ...readers, functions: ['f'] }, { aid: 'a2', isConversation: { id: 'c2', active: true } }, {}, null]) {
      assert.deepEqual((await save({ ai }, patched))['options.ai'], ai)
    }
  }
})

// ---------- signed versions ----------
function signing(row) {
  const rows = []
  const reads = [] // whose content alone was read
  const collection = {
    insertOne: async (doc) => { rows.push(structuredClone(doc)) },
    findOne: async (q, { sort, projection } = {}) => projection?.content === 1 ? (reads.push(q._id), structuredClone(rows.find((r) => r._id === q._id) ?? null)) : structuredClone(rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)).sort((a, b) => (sort?.seq ? (a.seq - b.seq) * sort.seq : 0))[0] ?? null),
    // a list leaves the content out, as the real store's does
    find: (q, { projection } = {}) => ({ toArray: async () => structuredClone(rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)).sort((a, b) => a.seq - b.seq))
      .map((r) => { if (projection?.content === 0) delete r.content; return r }) }),
    createIndex: async () => {}, updateOne: async () => {}, updateMany: async () => {},
  }
  // signer: in the slate's team, so they may sign it off, and may not edit it
  const may = { viewer: false, commenter: false, stranger: false, signer: false, editor: true, owner: true }
  let made = 0
  const core = createAttestations({
    store: createAttestationStore({ attestations: collection, keys: collection }),
    resolveSlateForUser: async (_shareId, userId) => (userId in may ? { slate: structuredClone(row), canRead: true, canEdit: may[userId] } : null),
    authorizeTokenForSlate: async () => ({ slate: structuredClone(row), authorized: true }),
    loadUser: async (_id) => ({ _id, orgId: 'team', profile: { firstName: _id } }), loadUsers: async () => [], slateChangers: async () => [],
    findSlate: async () => row, heldBack: async () => false, record: async () => {}, render: async () => ({ png: Buffer.from('png') }), pdf: async () => Buffer.from('pdf'),
    zip: writeZip,
    newId: () => `att${String(++made).padStart(20, '0')}`, now: () => Date.parse('2026-12-22T09:00:00Z'), origin: () => 'https://app.example',
    retention: () => null, signingKey: () => Buffer.alloc(32, 7),
  })
  // every file its addresses give this reader, opened
  const opened = async (view) => {
    const files = {}
    for (const [file, address] of Object.entries(view.downloads ?? {})) {
      if (file === 'expiresAt') continue
      const { searchParams: q } = new URL(address)
      const { bytes } = await core.download(view.attestationId, file, { expires: q.get('expires'), sig: q.get('sig'), for: q.get('for') ?? '' })
      if (file === 'evidence.zip') files.pack = unpacked(bytes)
      else files[file] = String(bytes)
    }
    return files
  }
  return { core, rows, reads, opened, may }
}
const person = (userId) => ({ kind: 'person', userId, scopes: [] })
const agent = (userId) => ({ kind: 'agent', userId, tokenId: 't', scopes: [] })

const unpacked = (bytes) => Object.fromEntries([...readZip(Buffer.from(bytes))].map(([name, open]) => [name, String(open())]))

// The check page's own script, run on a file as a visitor's browser does. → what the page says
async function checkedOnPage(record, text) {
  const html = verifyPage(record, { nonce: 'n' })
  const on = {}
  const element = (id) => ({ id, className: '', textContent: '', files: [], classList: { add() {}, remove() {} }, addEventListener: (type, fn) => { on[`${id}:${type}`] = fn } })
  const elements = Object.fromEntries(['result', 'file', 'drop', 'copy'].map((id) => [id, element(id)]))
  const { crypto } = globalThis
  vm.runInNewContext(/<script nonce="n"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1], {
    document: { body: { dataset: { hash: /data-hash="([0-9a-f]{64})"/.exec(html)[1] } }, getElementById: (id) => elements[id] },
    crypto, TextEncoder, TextDecoder, Uint8Array, navigator: {},
  })
  const bytes = Buffer.from(text)
  elements.file.files = [{ name: 'slate.json', arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }]
  await on['file:change']()
  return elements.result.textContent
}
const SIGNED = /^This file is the signed-off version \(it matches as it is\)/

// Everything a pack says about itself, checked with what is in it and the public record.
async function verifiesPack(core, pack, rowId, { exact }, name) {
  const record = JSON.parse(pack['record.json'])
  const open = await core.get({ kind: 'visitor', userId: null }, { attestationId: rowId })
  for (const key of ['contentHash', 'entryHash', 'previous', 'chain']) assert.equal(record[key], open[key], `${name}: ${key} as the check page says`)
  assert.equal(open.chainOk, true, name)
  const history = JSON.parse(pack['review-history.json'])
  history.forEach((entry, at) => {
    assert.equal(chainOf(entry.previous, entry.entryHash), entry.chain, `${name}: sign-off ${entry.seq}`)
    if (at) assert.equal(entry.previous, history[at - 1].chain, name)
  })
  assert.equal(history.at(-1).chain, record.chain, name)
  assert.ok(pack['README.txt'].includes(record.contentHash))
  assert.equal('slate.json' in pack, exact, name)
  assert.equal(pack['README.txt'].includes('The full file is available to people who can edit the slate.'), !exact, name)
  if (exact) {
    assert.equal(sha256Hex(Buffer.from(pack['slate.json'])), record.contentHash, name)
    assert.match(await checkedOnPage(open, pack['slate.json']), SIGNED, name)
  }
}

// An older version, with the words in its file: its file, its hash and its place in the chain agree.
function signedBefore(rows, row, extra = {}) {
  const old = canonicalSlate(row, { makersWords: true })
  assert.ok(old.text.includes(MARK))
  Object.assign(rows[0], { content: old.text, contentHash: old.hash, contentBytes: old.bytes, ...extra })
  delete rows[0].exactForAll // (an older version does not say it)
  rows[0].entryHash = recordHash(rows[0])
  rows[0].chain = chainOf(rows[0].previous, rows[0].entryHash)
  assert.equal(verifyRecords(rows).ok, true)
  return old
}
const VISITOR = { kind: 'visitor', userId: null }
const EVERYONE = [...READERS, ['signer', false]]
const ALL_FILES = ['pack', 'picture.png', 'report.pdf', 'slate.json']

test('a new pack: none of it is in it, every reader has all its files, and each verifies', async () => {
  const row = made()
  const { core, rows, opened } = signing(row)
  await core.attest(person('owner'), { shareId: 'words', note: 'Read and agreed by the team.' })
  assert.equal(says(rows), false, 'left out before anything was hashed')
  assert.equal(verifyRecords(rows).ok, true)
  for (const who of [...EVERYONE.map(([id]) => person(id)), ...EVERYONE.map(([id]) => agent(id)), VISITOR]) {
    const name = `${who.kind} ${who.userId}`
    const files = await opened(await core.get(who, { attestationId: rows[0]._id }))
    assert.deepEqual(Object.keys(files).sort(), ALL_FILES, name)
    assert.equal(says(files), false, name)
    assert.equal(files['slate.json'], rows[0].content, name)
    await verifiesPack(core, files.pack, rows[0]._id, { exact: true }, name)
  }
})

test('an old pack: its bytes, hash and chain are never changed; editors and its signer have the exact file, anyone else a pack that says what is not in it, and each verifies', async () => {
  const row = made()
  const { core, rows, opened } = signing(row)
  await core.attest(person('owner'), { shareId: 'words', note: 'Read and agreed by the team.' })
  const old = signedBefore(rows, row, { reviewer: { userId: 'signer', name: 'Sam' }, publicAtSignOff: true })
  const before = structuredClone(rows)
  const readers = [...EVERYONE.flatMap(([id, may]) => [[person(id), may || id === 'signer'], [agent(id), may || id === 'signer']]), [VISITOR, false]]
  // public (anyone may open the files), then private (each address asks again)
  for (const isPublic of [true, false]) {
    row.options.isPublic = isPublic
    const old2 = canonicalSlate(row, { makersWords: true })
    if (!isPublic) signedBefore(rows, row, { publicAtSignOff: false })
    const kept = structuredClone(rows)
    for (const [who, exact] of readers) {
      const name = `${isPublic ? 'public' : 'private'}, ${who.kind} ${who.userId}`
      if (who === VISITOR && !isPublic) continue
      if (who.userId) {
        const list = await core.list(who, { shareId: 'words' })
        assert.deepEqual([list.current.reviewed, list.current.contentHash, list.chain.ok], [true, old2.hash, true], name)
        assert.equal('slate.json' in list.attestations[0].downloads, exact, `${name}: no address that would be refused`)
      }
      const view = await core.get(who, { attestationId: rows[0]._id })
      const files = await opened(view)
      assert.deepEqual(Object.keys(files).sort(), exact ? ALL_FILES : ALL_FILES.slice(0, 3), name)
      assert.equal(says(files), exact, name)
      if (exact) assert.equal(files['slate.json'], old2.text, name)
      await verifiesPack(core, files.pack, rows[0]._id, { exact }, name)
      if (!exact) {
        // the check page has no dead link, and says it in one sentence
        const html = verifyPage({ ...view, access: 'full' }, { nonce: 'n' })
        assert.ok(!html.includes('slate JSON</a>') && html.includes('The full file is available to people who can edit the slate.'), name)
        assert.ok(!html.includes('"undefined"'), name)
        // an address made for the picture opens nothing else
        const q = new URL(view.downloads['picture.png']).searchParams
        await assert.rejects(core.download(rows[0]._id, 'slate.json', { expires: q.get('expires'), sig: q.get('sig'), for: q.get('for') ?? '' }), { status: 403 })
        if (who.userId) await assert.rejects(core.content(who, rows[0]._id), { status: 403, message: 'The full file is available to people who can edit the slate.' })
      }
    }
    assert.deepEqual(rows, kept, 'nothing stored was changed by reading')
  }
  assert.equal(before[0].contentHash, old.hash)
  // someone who could edit when the address was made, and no longer can: asked again at the download
  const { downloads } = await core.get(person('editor'), { attestationId: rows[0]._id })
  const q = new URL(downloads['slate.json']).searchParams
  const later = signing(row)
  later.rows.push(...structuredClone(rows))
  later.may.editor = false
  await assert.rejects(later.core.download(rows[0]._id, 'slate.json', { expires: q.get('expires'), sig: q.get('sig'), for: 'editor' }), { status: 403 })
  // the page sends back the hash it was shown; the next sign-off follows the old one in the chain
  await core.attest(person('editor'), { shareId: 'words', note: 'Read again, still right.', expectedHash: rows[0].contentHash })
  assert.equal(verifyRecords(rows).ok, true)
  assert.equal(says(rows[1]), false)
  row.nodes[0].options.text = 'Another note'
  assert.equal((await core.list(person('viewer'), { shareId: 'words' })).current.reviewed, false, 'a changed slate is not the signed one')
})

test('a list reads no version\'s content; of older ones, for someone who may not have all of it, only so much', async () => {
  const row = made()
  const { core, rows, reads } = signing(row)
  for (let i = 0; i < 6; i += 1) {
    row.nodes[0].options.text = `Read ${i}`
    await core.attest(person('owner'), { shareId: 'words', note: 'Read and agreed by the team.' })
  }
  row.orgId = 'team' // everyone here is in it, so each version's files are for them
  const jsons = async (who) => (await core.list(person(who), { shareId: 'words' })).attestations.map((a) => 'slate.json' in a.downloads)
  reads.length = 0
  assert.deepEqual(await jsons('viewer'), Array(6).fill(true))
  assert.deepEqual(reads, [], 'each says it itself')
  // older versions, each a third of what a list may read: the newest three are looked at
  for (const old of rows) { delete old.exactForAll; old.contentBytes = Math.floor(LIST_READS_BYTES / 3) }
  assert.deepEqual(await jsons('viewer'), [true, true, true, false, false, false])
  assert.deepEqual(reads, rows.slice(3).reverse().map((r) => r._id))
  assert.ok((await core.get(person('viewer'), { attestationId: rows[0]._id })).downloads['slate.json'], 'its own page offers it')
  reads.length = 0
  assert.deepEqual(await jsons('editor'), Array(6).fill(true))
  assert.deepEqual(reads, [], 'an editor has every file')
})

test('evidence sent to a compliance tool is without it, whoever sends it, and verifies', async () => {
  const row = made()
  const { core, rows } = signing(row)
  await core.attest(person('owner'), { shareId: 'words', note: 'Read and agreed by the team.' })
  for (const [when, exact] of [['new', true], ['old', false]]) {
    if (when === 'old') signedBefore(rows, row)
    for (const who of [person('owner'), person('editor'), person('viewer'), agent('owner')]) {
      const name = `${when}, ${who.kind} ${who.userId}`
      const zip = await core.evidenceFor(who, rows[0]._id, { accept: ['application/zip'] })
      for (const pack of [unpacked(zip.bytes), unpacked((await core.bundleFor(who, rows[0]._id)).bytes)]) {
        assert.equal(says(pack), false, name)
        await verifiesPack(core, pack, rows[0]._id, { exact }, name)
      }
      const pdf = await core.evidenceFor(who, rows[0]._id, { accept: ['application/pdf'] })
      assert.ok(pdf.bytes.length && pdf.description.includes(rows[0].contentHash))
    }
  }
})

test('what counts as saying it: state flags and empty fields do not, so an old version without words keeps its file for everyone', async () => {
  for (const quiet of [{}, { ai: { aid: 'a', isConversation: { id: 'c', active: false, dormant: true } } }, { templatePrompt: '', uploadedFiles: [], welcomeAid: null, ai: {} }])
    assert.equal(saysMakersWords({ name: 'Plan', ...quiet }), false, JSON.stringify(quiet))
  for (const [key, value] of Object.entries(words())) assert.equal(saysMakersWords({ [key]: value }), true, key)
  assert.equal(saysMakersWords({ up: { shareId: ABOVE } }), true)
})

test('version history: a slate’s versions are its owner’s and a project manager’s, each their own only', async () => {
  const slate = made({ projectId: 'p1' })
  const rows = [['v-owner', 'owner'], ['v-manager', 'manager']].map(([_id, userId]) => ({ _id, userId, slateId: slate._id, created: new Date(0),
    snapshot: JSON.stringify({ options: { ...(userId === 'owner' && words()), name: 'Then' }, nodes: slate.nodes }) }))
  const match = (q) => (row) => Object.entries(q).every(([key, value]) => (key === '$or' ? value.some((one) => match(one)(row)) : value && Object.hasOwn(value, '$ne') ? row[key] !== value.$ne : value?.$exists === false ? !(key in row) : (value?.$in ?? [value]).includes(row[key] ?? null)))
  const versions = createSlateVersions({
    snapshots: { find: async (q) => rows.filter(match(q)), count: async (q) => rows.filter(match(q)).length, findOne: async (q) => rows.find(match(q)) ?? null },
    projectRoleOf: async (_slate, who) => ({ manager: 'manager', editor: 'editor' })[who.userId] ?? null, projectCan: (role) => role === 'manager', saveCore: {},
  })
  for (const [id] of [...EVERYONE, ['manager']]) for (const who of [person(id), agent(id)]) {
    const name = `${who.kind} ${id}`
    if (id === 'owner') {
      assert.equal(says(await versions.get(who, slate, { versionId: 'v-owner' })), true, name)
      continue
    }
    await assert.rejects(versions.get(who, slate, { versionId: 'v-owner' }), name)
    if (id === 'manager') assert.equal(says([await versions.list(who, slate, {}), await versions.get(who, slate, { versionId: 'v-manager' })]), false, name)
    else await assert.rejects(versions.list(who, slate, {}), name)
  }
})

test('a slate kept before its notes were taken away: a manager of its project opens it too, and none of it is in it', async () => {
  const rows = []
  const slate = made({ projectId: 'p1' })
  const keep = createEmptiedKeeper({ slates: { findOne: async () => slate }, onError: (error) => { throw error },
    snapshots: { findOne: async () => null, insertOne: async (row) => { rows.push(row) }, find: () => ({ toArray: async () => [] }) } })
  assert.equal(await keep({ kind: 'saved', slate, set: { nodes: [] } }), true)
  assert.equal(says(rows), false)
  assert.deepEqual(JSON.parse(rows[0].snapshot).nodes, slate.nodes)
})

// ---------- the list itself ----------
test('the list is one file’s, and the doors read it from there', () => {
  const app = (file) => readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8')
  assert.deepEqual(Object.keys(withoutMakersWords({ ...words(), name: 'Plan' })), ['name'])
  assert.deepEqual([...MAKERS_WORDS].sort(), Object.keys(words()).sort(), 'every one of them is marked in these tests')
  assert.match(app('server/methods/slates.js'), /methods\.slates\.open\] = async function openSlates\(opts\) \{\n  const began = performance\.now\(\)\n  const user = await Meteor\.userAsync\(\)\n(?:  \/\/ .*\n)*  if \(opts\?\.openTo !== undefined\) \{\n    const own = .*userId: user\._id \}.*\n    return \{ openTo: own \? \(await whoOpens\(\[own\], user\._id\)\)\.get\(own\._id\) \?\? null : null \}\n  \}\n  let answer = await getSlatesForUser\(opts, user, \{ inPage: true \}\)\n  if \(opts\?\.shareId && !answer\) await sameTime\(began\)\n(?:  \/\/ .*\n)*  if \(opts\?\.shareId && answer\?\.slateBase\) \{\n    const \{ slate, copy \} = await checkCopies\.open\(.*\n.*\n  \}\n(?:  \/\/ .*\n)*  if \(opts\?\.roomSays !== undefined\) return answer\?\.slateBase \? replacedValues\.answer\(answer\.slateBase, opts\.roomSays, opts\.since === true, \{ mayEdit: answer\.accessLevel === CONSTANTS\.slateAccessPermissions\.edit\.id \}\) : null\n(?:  \/\/ .*\n)*  if \(opts\?\.putBackSince !== undefined\) \{\n    if \(!answer\?\.slateBase \|\| answer\.accessLevel !== CONSTANTS\.slateAccessPermissions\.edit\.id \|\| .*\) return null\n    return \{ putBack: await putBackBy\(\{ \.\.\.restoredVersions, keptSince: \(viewer, slate, since\) => slateVersions\.keptSince\(\{ kind: 'person', userId: viewer\._id \}, slate, since\)\.catch\(\(\) => false\) \}, answer\.slateBase, user, opts\.putBackSince\) \}\n  \}\n(?:  \/\/ .*\n)?  if \(answer\?\.accessLevel && opts\.projectKey\) await projectAccess\.arrive\(.*\)\n  const theirs = openAnswerFor\(answer, user\?\._id\)\n(?:  \/\/ .*\n)+  if \(Number\.isFinite\(opts\?\.standsOn\) && theirs\?\.slateBase && theirs\.accessLevel === CONSTANTS\.slateAccessPermissions\.edit\.id\) \{\n    const restored = .*\n    if \(restored\) theirs\.restored = restored\n  \}\n(?:  \/\/ .*\n)*  if \(opts\?\.page \|\| opts\?\.wordsGone\) \{\n    const \[who, mayEdit\] = \[\{ kind: 'person', userId: user\?\._id \}, user && theirs\?\.slateBase && theirs\.accessLevel === CONSTANTS\.slateAccessPermissions\.edit\.id\]\n    if \(mayEdit && opts\.wordsGone\?\.said\) await slateVersions\.wordsSaid\(who, answer\.slateBase, opts\.wordsGone\.said\)\n    const wordsGone = mayEdit && !opts\.wordsGone\?\.said \? await slateVersions\.wordsGone\(who, answer\.slateBase\)\.catch\(\(\) => \[\]\) : \[\]\n    if \(opts\.wordsGone\) return \{ wordsGone \}\n    if \(wordsGone\.length\) theirs\.wordsGone = wordsGone\n  \}\n  \/\/ .*\n  if \(.*\) return theirs\n  \/\/ .*\n  const opening = theirs\.slateBase \? .*giveOpening\(this, answer\.slateBase, opts\.page\) : null\n  \/\/ .*\n  const slate = theirs\.accessLevel \? theirs\.slateBase : null\n  const inProject = Boolean\(.*\)\n  const who = \{ userId: user\?\._id, shareId: opts\.shareId \}\n  const \{ museums \} = .*\n  const \[outsideSearch, makePictures, freePictures, outsideApps, picturesNeedPro\] = .*\n(?:  \/\/ .*\n)*  const guestAnswers = !user && theirs\.slateBase && asksQuestions\(slateBoards\(answer\.slateBase\)\)\n    \? !\(await import\('\.\.\/sso'\)\)\.ssoOnlyServer\(\) && !\(await classSlate\(opts\.shareId\)\) : null\n(?:  \/\/ .*\n){2}  return \{ \.\.\.theirs, \.\.\.\(opening && \{ opening \}\), \.\.\.\(inProject && \{ inProject \}\), outsideSearch, makePictures, freePictures, outsideApps, picturesNeedPro, \.\.\.\(guestAnswers !== null && \{ guestAnswers \}\) \}\n\}/)
  // what a page is told of its room's older values is of its notes alone, as they are stored for every reader (and the slate's revision,
  // to find its last saves by)
  assert.doesNotMatch(app('server/replaced-values.mjs'), /slate\.(?!nodes|revision\b)[a-z]/)
  // (the publication of one slate is its owner's alone: meteor-publications.test.mjs runs it)
  // the page's own first HTML reads named fields, none of these
  for (const file of ['canvas-shell-board.mjs', 'canvas-shell.mjs', 'link-only-slate.mjs', 'course-shell-read.mjs']) {
    for (const key of MAKERS_WORDS) assert.ok(!app(`server/first-load/${file}`).includes(`options.${key}'`), `${file} ${key}`)
  }
  const slate = made()
  const kept = structuredClone(slate)
  for (const access of [{}, { canEdit: true }, { isOwner: true }]) slateForReader(slate, access)
  assert.deepEqual(slate, kept, 'the stored slate is never changed')
})
