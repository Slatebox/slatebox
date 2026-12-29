// Signed-off diagram versions (server/attestations): the canonical JSON and its hash, who may sign
// off and read, the self-review flag, the chain of sign-offs, the public verifier, signed downloads,
// retention, the evidence bundle, and diagram imports from draw.io, Visio and Lucid.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { deflateRawSync } from 'node:zlib'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { readFileSync } from 'node:fs'
import { slateLineLayout } from 'slateboxjs/lines'
import { canonicalJson, canonicalSlate, checkFile, signedAsIs, slateFromCanonical } from '../web/app/server/attestations/canonical.mjs'
import { createAttestations, studentReviewer, retentionDays, verifyRecords, sourcesOf, recordHash, chainOf, GENESIS, MIN_RETENTION_DAYS, DAY, V1_FROM } from '../web/app/server/attestations/core.mjs'
import { createAttestationStore, ensureAttestationIndexes, lastAttestedFrom, slateChangersFrom, slateChangersPipeline } from '../web/app/server/attestations/store.mjs'
import { createBudget, mountAttestationRoutes } from '../web/app/server/attestations/routes.mjs'
// The evidence bundle's zip, and the import's readers: one shared code path (server/diagram-import, slates.importDiagram).
import { readZip, writeZip, ZipError } from '../web/app/server/diagram-import/zip.mjs'
import { parseXml, XmlError } from '../web/app/server/diagram-import/xml.mjs'
import { importPlans as graphPlans, readDiagram, formatOf, DiagramImportError } from '../web/app/server/diagram-import/index.mjs'
import { parseCsv } from '../web/app/server/diagram-import/readers/lucid-csv.mjs'
import { attestationPdf, pdfLines, PHOTOS_LEFT_OUT, signedOffPicture, slateSvg, pdfSafe } from '../web/app/server/attestations/render.mjs'
import { notFoundPage, verifyPage, verifyHeaders } from '../web/app/server/attestations/verify-page.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { buildEntry } from '../web/app/server/audit/events.mjs'
import { principalFromVisitor } from '../web/app/server/actions/principal.mjs'
import { evidenceBundleFor } from '../web/app/server/evidence/bundles.mjs'
import { drawnWords } from './certificate-pdf-read.mjs'
import { pdfWords } from './pdf-words.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { reviewRetention, SETTINGS } from '../self-host/rootfs/opt/slatebox/lib/settings.mjs'
import { createStudentMarks } from '../web/app/server/roster/student-marks.mjs'
import { memoryCollection } from './sharing-test-stores.mjs'
import { createDrawnQuestions, sealOf } from '../web/app/server/rooms/drawn-questions.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { withQuestionsOf } from '../web/app/imports/api/common/notes-back.mjs'
import { HIDDEN_FROM_SIGNER, hiddenFromSigner, questionsNotice, NO_CHANGES_FIRST, NO_CHANGES_SINCE_LAST, STATEMENT_NOTE, ownChangeWords, saversWords, unconfirmedNotice, selfReviewWarning, selfReviewTooltip, SELF_REVIEW_FIRST, SELF_REVIEW_SINCE_LAST, SELF_REVIEW_TOOLTIP_FIRST, SELF_REVIEW_TOOLTIP_SINCE_LAST } from '../web/app/imports/api/common/sign-off-words.mjs'

const sha = (text) => createHash('sha256').update(text).digest('hex')
const note = (id, text, extra = {}) => ({ options: { id, text, xPos: 5000, yPos: 5000, width: 160, height: 80, ...extra }, relationships: { associations: [] } })

// ------------------------------------------------------------------ fakes

// The collection calls store.mjs makes, with the unique (slateId, seq) index.
function fakeCollection() {
  const rows = []
  const project = (row, projection) => {
    if (!projection) return structuredClone(row)
    const copy = structuredClone(row)
    for (const [key, keep] of Object.entries(projection)) if (!keep) delete copy[key]
    return copy
  }
  const matches = (value, v) => {
    if (v && typeof v === 'object' && '$in' in v) return v.$in.includes(value)
    if (v && typeof v === 'object' && '$ne' in v) return value !== v.$ne
    if (v && typeof v === 'object' && '$regex' in v) return typeof value === 'string' && new RegExp(v.$regex).test(value)
    return value === v
  }
  const select = (q) => rows.filter((r) => Object.entries(q).every(([k, v]) => matches(k.split('.').reduce((at, key) => at?.[key], r), v)))
  return {
    rows,
    async insertOne(doc) {
      if (rows.some((r) => r._id === doc._id || (r.slateId === doc.slateId && r.seq === doc.seq))) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
      rows.push(structuredClone(doc))
    },
    async findOne(q, { sort, projection } = {}) {
      let found = select(q)
      if (sort?.seq) found = found.sort((a, b) => (a.seq - b.seq) * sort.seq)
      return found[0] ? project(found[0], projection) : null
    },
    find(q, { sort, projection } = {}) {
      return { toArray: async () => select(q).sort((a, b) => (sort?.seq ? (a.seq - b.seq) * sort.seq : 0)).map((r) => project(r, projection)) }
    },
    async updateMany(q, update) {
      const hit = select(q)
      for (const r of hit) {
        for (const key of Object.keys(update.$unset || {})) delete r[key]
        Object.assign(r, update.$set || {})
      }
      return { modifiedCount: hit.length }
    },
    async updateOne(q, update, { upsert } = {}) {
      if (!select(q).length && upsert) rows.push({ ...q, ...update.$setOnInsert })
    },
    async createIndex() {},
  }
}

// The save core's event log as the aggregate store.mjs runs on it ($match on slateId and a revision range, $group by
// person, kind, writer and way in). The aggregate itself runs in attestations-mongo.test.mjs.
function fakeEvents(events) {
  return {
    aggregate(pipeline) {
      const [{ $match: match }, { $group: group }] = pipeline
      assert.equal(pipeline.length, 2, 'no $sort or $limit: every save counts')
      assert.deepEqual([Object.keys(group), Object.keys(group._id)], [['_id', 'saves', 'first'], ['userId', 'kind', 'source', 'via']])
      const groups = new Map()
      for (const e of events) {
        if (e.slateId !== match.slateId || !(e.revision > match.revision.$gt && e.revision <= match.revision.$lte)) continue
        const token = e.actor?.tokenId
        const _id = { userId: e.actor?.userId, kind: e.actor?.kind, source: e.source, via: typeof token !== 'string' ? null : token.includes(':') ? token.split(':')[0] : 'token' }
        const key = JSON.stringify(_id)
        const row = groups.get(key) || { _id, saves: 0, first: e.revision }
        row.saves += 1
        row.first = Math.min(row.first, e.revision)
        groups.set(key, row)
      }
      return { toArray: async () => [...groups.values()] }
    },
  }
}

// The activity log's events as lastAttestedFrom reads them: the entries the core recorded, in the
// slate's team's scope.
function fakeAuditEvents(recorded, at) {
  return {
    find(q) {
      const rows = recorded
        .map((entry, i) => ({ ...entry, scope: entry.orgId || 'server', at: entry.at ?? new Date(at() + i) }))
        .filter((r) => r.scope === q.scope && r.slateId === q.slateId && r.action === q.action)
      let sorted = rows
      const cursor = {
        sort: (spec) => { sorted = [...rows].sort((a, b) => (a.at - b.at) * spec.at); return cursor },
        limit: (n) => { sorted = sorted.slice(0, n); return cursor },
        toArray: async () => sorted,
      }
      return cursor
    },
  }
}

function makeWorld({ cloud = true } = {}) {
  const attestationsCol = fakeCollection()
  const keys = fakeCollection()
  const store = createAttestationStore({ attestations: attestationsCol, keys })
  const drawnCol = createMemoryCollection('drawnQuestions')
  const drawn = createDrawnQuestions({ collection: drawnCol })
  const users = new Map([
    ['ana', { _id: 'ana', orgId: 'org', profile: { firstName: 'Ana', lastName: 'Lima' }, emails: [{ address: 'ana@example.com' }] }],
    ['ben', { _id: 'ben', orgId: 'org', profile: { firstName: 'Ben', lastName: 'Ode' } }],
    ['cy', { _id: 'cy', orgId: 'other', profile: { firstName: 'Cy' } }],
    ['gus', { _id: 'gus', isAnonymous: true }],
    ['noname', { _id: 'noname', orgId: 'org', profile: {}, emails: [{ address: 'quiet.person@example.com' }] }],
  ])
  const slates = new Map([
    ['plan', { _id: 's-plan', shareId: 'plan', userId: 'ana', orgId: 'org', revision: 3, options: { id: 's-plan', name: 'Payments data flow', isPrivate: true, staticImage: 'https://x/1.png' }, nodes: [note('a', 'Web app'), note('b', 'Database', { link: { show: true, type: 'url', data: 'https://github.com/acme/pay/commit/0123456789abcdef0123456789abcdef01234567' } })] }],
    ['pub', { _id: 's-pub', shareId: 'pub', userId: 'ben', orgId: 'org', revision: 1, options: { id: 's-pub', name: 'Public map', isPublic: true }, nodes: [note('p', 'Idea')] }],
    ['mine', { _id: 's-mine', shareId: 'mine', userId: 'ana', revision: 1, options: { id: 's-mine', name: 'My own map', isPrivate: true }, nodes: [note('m', 'First')] }],
  ])
  // Who can do what: ana and ben edit plan; cy only reads it (another team); noname reads it (same team).
  const access = { plan: { ana: 'edit', ben: 'edit', cy: 'read', noname: 'read', gus: 'read' }, pub: { ana: 'read', ben: 'edit', cy: 'read' }, mine: { ana: 'edit' } }
  const events = [
    { slateId: 's-plan', revision: 1, actor: { kind: 'person', userId: 'ana' } },
    { slateId: 's-plan', revision: 2, actor: { kind: 'agent', userId: 'ana', tokenId: 't1' } },
    { slateId: 's-plan', revision: 3, actor: { kind: 'person', userId: 'ben' } },
  ]
  const recorded = []
  let clock = Date.parse('2026-11-30T10:00:00Z')
  let ids = 0
  const tokens = { 'tok-read': { userId: 'ana', slates: ['plan', 'mine'] } }
  const deps = {
    store,
    resolveSlateForUser: async (shareId, userId) => {
      const slate = slates.get(shareId)
      const level = access[shareId]?.[userId]
      return slate && level ? { slate: structuredClone(slate), canRead: true, canEdit: level === 'edit' } : null
    },
    authorizeTokenForSlate: async (token, shareId) => {
      const known = tokens[token._id]
      const ok = known && known.userId === token.userId && known.slates.includes(shareId)
      return { slate: ok ? structuredClone(slates.get(shareId)) : null, authorized: Boolean(ok) }
    },
    loadUser: async (id) => users.get(id) ?? null,
    loadUsers: async (list) => list.map((id) => users.get(id)).filter(Boolean),
    slateChangers: slateChangersFrom(fakeEvents(events)),
    lastAttested: (target) => lastAttestedFrom(fakeAuditEvents(recorded, () => clock), { cloud })(target),
    findSlate: async (shareId) => slates.get(shareId) ?? null,
    heldBack: async () => false,
    questionsDrawn: drawn.of,
    record: async (entry) => recorded.push(entry),
    render: async (slate, footer) => ({ png: Buffer.from(`png:${footer}`), width: 400, height: 300 }),
    pdf: async (record) => Buffer.from(`%PDF ${record.contentHash}`),
    zip: writeZip,
    newId: () => `att${String(++ids).padStart(20, '0')}`,
    now: () => clock,
    origin: () => 'https://app.example',
    retention: () => retentionDays({ cloud, settings: {} }),
    signingKey: () => Buffer.alloc(32, 7),
  }
  const core = createAttestations(deps)
  return { core, deps, store, drawn, drawnCol, attestationsCol, slates, access, events, recorded, users, tick: (ms) => (clock += ms) }
}
const person = (userId) => ({ kind: 'person', userId, scopes: [] })

// ------------------------------------------------------------------ canonical JSON

test('the canonical JSON is the same whatever the key order, and leaves out what the server keeps for itself', () => {
  const a = { shareId: 'x', revision: 4, lastSaved: 1, options: { name: 'N', id: 'i', staticImage: 'u1', searchName: 'n', styleOriginal: { nodes: [] } }, nodes: [{ options: { id: 'a', text: 'T', width: 1 } }] }
  const b = { nodes: [{ options: { width: 1, text: 'T', id: 'a' } }], options: { searchName: 'other', staticImage: 'u2', id: 'i', name: 'N' }, shareId: 'x', revision: 9 }
  const ca = canonicalSlate(a)
  assert.equal(ca.hash, canonicalSlate(b).hash)
  assert.equal(ca.hash, sha(ca.text), 'the hash is of the exact bytes a download holds')
  assert.ok(!ca.text.includes('staticImage') && !ca.text.includes('searchName') && !ca.text.includes('revision'))
  assert.ok(!/\s/.test(ca.text.replace(/"[^"]*"/g, '')), 'no spaces between tokens')
  // A changed note changes the hash.
  assert.notEqual(ca.hash, canonicalSlate({ ...a, nodes: [{ options: { id: 'a', text: 'T!', width: 1 } }] }).hash)
  assert.equal(canonicalJson({ b: undefined, a: [1, undefined, NaN] }), '{"a":[1,null,null]}')
})

test('a file is checked as it is, or read as JSON and made canonical again (an editor pretty-printed it)', () => {
  const { text, hash } = canonicalSlate({ shareId: 's', options: { name: 'N' }, nodes: [] })
  assert.deepEqual(checkFile(Buffer.from(text), hash), { matches: true, how: 'bytes', hash })
  const pretty = JSON.stringify(JSON.parse(text), null, 2)
  assert.equal(checkFile(Buffer.from(pretty), hash).how, 'canonical')
  assert.equal(checkFile(Buffer.from(text.replace('"N"', '"M"')), hash).matches, false)
  assert.equal(checkFile(Buffer.from('not json'), hash).matches, false)
  assert.deepEqual(slateFromCanonical(JSON.parse(text)).options, { name: 'N' })
})

// ------------------------------------------------------------------ signing off

test('who changed a board since the last sign-off: a person\'s own click in Linear cards by name, what an agent moved for her as an agent\'s', async () => {
  const board = (revision, actor) => ({ slateId: 's-plan', revision, source: 'workshop', actor })
  for (const [actor, said] of [
    [{ kind: 'person', userId: 'ana' }, { userId: 'ana', name: 'Ana Lima' }],
    [{ kind: 'agent', userId: 'ana' }, { userId: 'ana', name: 'Ana Lima', agent: true }],
    [{ kind: 'agent', userId: 'ana', tokenId: 'cards:linear' }, { userId: 'ana', name: 'Ana Lima', agent: true }],
  ]) {
    const w = makeWorld()
    await w.core.attest(person('ben'), { shareId: 'plan', note: 'Checked the board.' })
    w.slates.get('plan').revision = 4
    w.events.push(board(4, actor))
    const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'Checked the board.' })
    const row = await w.store.byId(attestation.attestationId)
    assert.deepEqual(row.changedBy, [said])
  }
})

test('an editor signs off: the record names them, the hash, the sources, and the activity log gets diagram.attested', async () => {
  const w = makeWorld()
  const before = canonicalSlate(w.slates.get('plan'))
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked against the prod VPC.', sources: [{ url: 'https://github.com/acme/pay/pull/12', label: 'PR 12' }], expectedHash: before.hash })
  assert.equal(attestation.contentHash, before.hash)
  assert.equal(attestation.reviewer.name, 'Ana Lima')
  assert.equal(attestation.seq, 1)
  assert.equal(attestation.previous, GENESIS)
  assert.equal(attestation.revision, 3)
  assert.equal(attestation.note, 'Checked against the prod VPC.')
  assert.equal(attestation.verifyUrl, `https://app.example/verify/${attestation.attestationId}`)
  assert.deepEqual(attestation.sources.map((s) => s.kind), ['link', 'commit'], 'the commit link on a note is added')
  assert.equal(attestation.sources[1].sha, '0123456789abcdef0123456789abcdef01234567')
  assert.ok(attestation.downloads['evidence.zip'].startsWith(`https://app.example/attestations/${attestation.attestationId}/evidence.zip?expires=`))
  // The record is kept 24 months on Cloud.
  assert.equal(new Date(attestation.expiresAt) - new Date(attestation.reviewedAt), MIN_RETENTION_DAYS * 86_400_000)
  // The frozen JSON is stored with the record: a later edit does not change it.
  w.slates.get('plan').nodes.push(note('c', 'New'))
  const stored = await w.store.byId(attestation.attestationId)
  assert.equal(sha(stored.content), before.hash)
  // The activity log's entry: ids, the hash and the flag, never the note.
  assert.equal(w.recorded.length, 1)
  const entry = w.recorded[0]
  assert.equal(entry.action, 'diagram.attested')
  assert.deepEqual(entry.details, { attestationId: attestation.attestationId, hash: before.hash, revision: 3, selfReview: true, ownChange: 'yes', seq: 1, chain: attestation.chain })
  assert.ok(!JSON.stringify(entry).includes('prod VPC'))
  // It is an entry the log keeps.
  const built = buildEntry({ ...entry, scope: 'org', at: new Date(), actor: { kind: 'person', userId: 'ana' }, via: 'app' })
  assert.equal(built.details.hash, before.hash)
})

test('the record says when the reviewer changed the slate themselves (their own edits or their agent\'s since the last sign-off)', async () => {
  const w = makeWorld()
  const first = await w.core.attest(person('ana'), { shareId: 'plan', note: 'First review.' })
  assert.equal(first.attestation.selfReview, true)
  assert.deepEqual(first.attestation.changedBy.map((p) => p.name).sort(), ['Ana Lima', 'Ben Ode'])
  // After that sign-off the log names only Ben: it does not name Ana (nor prove she changed nothing: ownChange below).
  w.events.push({ slateId: 's-plan', revision: 4, actor: { kind: 'person', userId: 'ben' } })
  w.slates.get('plan').revision = 4
  const second = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Second review.' })
  assert.equal(second.attestation.selfReview, false)
  assert.deepEqual(second.attestation.changedBy.map((p) => p.name), ['Ben Ode'])
  // Ben reviewing his own change is flagged.
  const third = await w.core.attest(person('ben'), { shareId: 'plan', note: 'Ben looks too.' })
  assert.equal(third.attestation.selfReview, false, 'nothing changed since the last sign-off')
  w.events.push({ slateId: 's-plan', revision: 5, actor: { kind: 'person', userId: 'ben' } })
  w.slates.get('plan').revision = 5
  assert.equal((await w.core.attest(person('ben'), { shareId: 'plan', note: 'Ben again.' })).attestation.selfReview, true)
})

test('the Mark as reviewed dialog: a first sign-off by someone who edited the slate says they made changes; a later one says since its last sign-off', async () => {
  const w = makeWorld()
  // First sign-off: Ana edited the slate, and there is no earlier sign-off to count from.
  const first = (await w.core.attest(person('ana'), { shareId: 'plan', note: 'First review.' })).attestation
  assert.equal(first.seq, 1)
  assert.equal(first.selfReview, true, 'the record keeps the self-review flag')
  assert.equal(selfReviewWarning(first), SELF_REVIEW_FIRST)
  assert.equal(selfReviewWarning(first), "You also made changes to this slate. A teammate's review is stronger evidence.")
  assert.doesNotMatch(selfReviewWarning(first), /last sign-off/)
  // A later sign-off after Ana changed it again: since its last sign-off.
  w.events.push({ slateId: 's-plan', revision: 4, actor: { kind: 'person', userId: 'ana' } })
  w.slates.get('plan').revision = 4
  const second = (await w.core.attest(person('ana'), { shareId: 'plan', note: 'Second review.' })).attestation
  assert.equal(second.seq, 2)
  assert.equal(second.selfReview, true)
  assert.equal(selfReviewWarning(second), SELF_REVIEW_SINCE_LAST)
  assert.match(selfReviewWarning(second), /since its last sign-off/)
  // Not flagged: no warning.
  w.events.push({ slateId: 's-plan', revision: 5, actor: { kind: 'person', userId: 'ben' } })
  w.slates.get('plan').revision = 5
  const third = (await w.core.attest(person('ana'), { shareId: 'plan', note: 'Third review.' })).attestation
  assert.equal(third.selfReview, false)
  assert.equal(selfReviewWarning(third), null)
})

test('Versions › Signed off: the Reviewed own change tooltip on a first record says the reviewer made changes; on a later one, since its last sign-off', async () => {
  const w = makeWorld()
  await w.core.attest(person('ana'), { shareId: 'plan', note: 'First review.' })
  w.events.push({ slateId: 's-plan', revision: 4, actor: { kind: 'person', userId: 'ana' } })
  w.slates.get('plan').revision = 4
  await w.core.attest(person('ana'), { shareId: 'plan', note: 'Second review.' })
  w.events.push({ slateId: 's-plan', revision: 5, actor: { kind: 'person', userId: 'ben' } })
  w.slates.get('plan').revision = 5
  await w.core.attest(person('ana'), { shareId: 'plan', note: 'Third review.' })
  // The records as the Versions panel reads them (attestations.list).
  const listed = (await w.core.list(person('ana'), { shareId: 'plan' })).attestations
  const bySeq = new Map(listed.map((a) => [a.seq, a]))
  assert.equal(bySeq.get(1).selfReview, true, 'the first record keeps the self-review flag')
  assert.equal(selfReviewTooltip(bySeq.get(1)), SELF_REVIEW_TOOLTIP_FIRST)
  assert.equal(selfReviewTooltip(bySeq.get(1)), "The person who signed off also made changes to this slate. A teammate's review is stronger evidence.")
  assert.doesNotMatch(selfReviewTooltip(bySeq.get(1)), /last sign-off/)
  assert.equal(bySeq.get(2).selfReview, true)
  assert.equal(selfReviewTooltip(bySeq.get(2)), SELF_REVIEW_TOOLTIP_SINCE_LAST)
  assert.match(selfReviewTooltip(bySeq.get(2)), /since its last sign-off/)
  assert.equal(bySeq.get(3).selfReview, false)
  assert.equal(selfReviewTooltip(bySeq.get(3)), null)
})

test('who may sign off: editors and team members who can open the slate; never a guest, an agent or a reader outside the team', async () => {
  const w = makeWorld()
  await assert.rejects(w.core.attest({ kind: 'agent', userId: 'ana', tokenId: 'tok-read' }, { shareId: 'plan', note: 'An agent' }), { status: 403, code: 'forbidden' })
  await assert.rejects(w.core.attest({ kind: 'guest', userId: 'gus' }, { shareId: 'plan', note: 'A guest' }), { status: 403 })
  await assert.rejects(w.core.attest(person('cy'), { shareId: 'plan', note: 'Outside reader' }), { status: 403, code: 'forbidden' })
  await assert.rejects(w.core.attest(person('cy'), { shareId: 'nope', note: 'Missing' }), { status: 404 })
  await assert.rejects(w.core.attest(null, { shareId: 'plan', note: 'Nobody' }), { status: 401 })
  // A reader in the slate's team reviews it.
  const ok = await w.core.attest(person('noname'), { shareId: 'plan', note: 'Security lead review.' })
  assert.equal(ok.attestation.reviewer.name, 'A Slatebox user', 'never named by their email address')
  assert.ok(!JSON.stringify(ok).includes('quiet.person'))
})

test('a note is required, a source is an https link, and a slate that changed since the review is refused', async () => {
  const w = makeWorld()
  await assert.rejects(w.core.attest(person('ana'), { shareId: 'plan', note: '  ' }), { status: 400, code: 'invalid_request' })
  await assert.rejects(w.core.attest(person('ana'), { shareId: 'plan', note: 'ok note', sources: [{ url: 'javascript:alert(1)' }] }), { status: 400 })
  await assert.rejects(w.core.attest(person('ana'), { shareId: 'plan', note: 'ok note', expectedHash: '0'.repeat(64) }), { status: 409, code: 'slate_changed' })
  assert.equal(w.recorded.length, 0)
  assert.deepEqual(sourcesOf({ nodes: [note('x', 'y', { link: { data: 'http://insecure/commit/abcdef1' } })] }), [], 'only https links are taken from notes')
})

test('two sign-offs at once: each takes its own place in the chain', async () => {
  const w = makeWorld()
  const [a, b] = await Promise.all([
    w.core.attest(person('ana'), { shareId: 'plan', note: 'One.' }),
    w.core.attest(person('ben'), { shareId: 'plan', note: 'Two.' }),
  ])
  assert.deepEqual([a.attestation.seq, b.attestation.seq].sort(), [1, 2])
  assert.equal(verifyRecords(await w.store.allForSlate('s-plan')).ok, true)
})

test('the chain of sign-offs shows an edited record, a removed one, and a rewritten link', async () => {
  const w = makeWorld()
  for (const text of ['One.', 'Two.', 'Three.']) await w.core.attest(person('ben'), { shareId: 'plan', note: text })
  const rows = await w.store.allForSlate('s-plan')
  assert.deepEqual(verifyRecords(rows), { ok: true, checked: 3, headSeq: 3, head: rows[2].chain, problem: null })
  const edited = structuredClone(rows)
  edited[1].note = 'Changed later.'
  assert.deepEqual(verifyRecords(edited).problem, { seq: 2, kind: 'edited' })
  assert.deepEqual(verifyRecords([rows[0], rows[2]]).problem, { seq: 2, kind: 'missing' })
  const relinked = structuredClone(rows)
  relinked[2].previous = GENESIS
  assert.equal(verifyRecords(relinked).problem.kind, 'edited')
  const listed = await w.core.list(person('cy'), { shareId: 'plan' })
  assert.equal(listed.chain.ok, true)
  assert.deepEqual(listed.attestations.map((a) => a.seq), [3, 2, 1])
  assert.equal(listed.current.reviewed, true)
})

test('the chain shows the newest records removed, the oldest removed before it could expire, and a full rewrite', async () => {
  const w = makeWorld()
  for (const text of ['One.', 'Two.', 'Three.']) await w.core.attest(person('ben'), { shareId: 'plan', note: text })
  const rows = await w.store.allForSlate('s-plan')
  const now = Date.parse('2026-12-01T00:00:00Z')
  const logged = { seq: 3, chain: rows[2].chain, at: rows[2].reviewedAt }
  assert.equal(verifyRecords(rows, { now, logged }).ok, true)
  // The head (seq 3) is gone: the activity log still names it.
  assert.deepEqual(verifyRecords(rows.slice(0, 2), { now, logged }).problem, { seq: 3, kind: 'truncated' })
  // In the app: removed from the store, the activity log's entry still there.
  w.attestationsCol.rows.splice(2, 1)
  const listed = await w.core.list(person('ben'), { shareId: 'plan' })
  assert.deepEqual(listed.chain.problem, { seq: 3, kind: 'truncated' })
  const record = await w.core.get(principalFromVisitor(null), { attestationId: rows[0]._id })
  assert.equal(record.chainOk, false)
  // Seq 1 is gone while seq 2 says the record before it is kept until 2028: not an expiry.
  assert.deepEqual(verifyRecords(rows.slice(1), { now, logged }).problem, { seq: 1, kind: 'truncated' })
  // Once that record could have expired, seq 2 may start the walk.
  const later = new Date(rows[1].previousExpiresAt).getTime() + 1
  assert.equal(verifyRecords(rows.slice(1), { now: later, logged }).ok, true)
  // A full rewrite: every record made again with a changed note and its chain recomputed. Each
  // record checks out against itself, but not against the chain the activity log holds.
  const rewritten = structuredClone(rows)
  let previous = GENESIS
  for (const row of rewritten) {
    row.note = `${row.note} (changed)`
    row.previous = previous
    row.entryHash = recordHash(row)
    row.chain = chainOf(previous, row.entryHash)
    previous = row.chain
  }
  assert.equal(verifyRecords(rewritten, { now }).ok, true, 'alone, a rewrite checks out')
  assert.deepEqual(verifyRecords(rewritten, { now, logged }).problem, { seq: 3, kind: 'rewritten' })
  // Every record expired at its time: the log's entry is old enough that nothing is wrong.
  assert.equal(verifyRecords([], { now: Date.parse(logged.at) + (MIN_RETENTION_DAYS + 1) * DAY, logged }).ok, true)
  assert.equal(verifyRecords([], { now, logged }).problem.kind, 'truncated')
  // A record from before RECORD_VERSION 2 (no previousExpiresAt): it may start the walk only once
  // a record made on the first day could have expired.
  const v1 = structuredClone(rows[1])
  for (const key of ['recordVersion', 'previousExpiresAt', 'publicAtSignOff']) delete v1[key]
  v1.entryHash = recordHash(v1)
  v1.chain = chainOf(v1.previous, v1.entryHash)
  assert.equal(verifyRecords([v1], { now }).problem.kind, 'truncated')
  assert.equal(verifyRecords([v1], { now: V1_FROM + MIN_RETENTION_DAYS * DAY }).ok, true)
})

test('a record made before RECORD_VERSION 2 still checks out; the slate\'s name is covered from version 2', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'One.' })
  const [row] = await w.store.allForSlate('s-plan')
  assert.equal(row.recordVersion, 2)
  const renamed = structuredClone(row)
  renamed.name = 'Something else'
  assert.deepEqual(verifyRecords([renamed]).problem, { seq: 1, kind: 'edited' })
  for (const [field, value] of [['orgId', 'other'], ['expiresAt', new Date(0)], ['publicAtSignOff', true]]) {
    assert.deepEqual(verifyRecords([{ ...structuredClone(row), [field]: value }]).problem, { seq: 1, kind: 'edited' }, field)
  }
  // A version 1 record (what test and prod hold from before): its own field list, name not covered.
  const v1 = structuredClone(row)
  for (const key of ['recordVersion', 'previousExpiresAt', 'publicAtSignOff']) delete v1[key]
  v1.entryHash = recordHash(v1)
  v1.chain = chainOf(GENESIS, v1.entryHash)
  assert.equal(verifyRecords([v1]).ok, true)
  assert.equal(verifyRecords([{ ...v1, name: 'Renamed' }]).ok, true, 'version 1 never covered the name')
  assert.ok(attestation)
})

test('expiry never goes down along the chain when the retention changes on a self-hosted server', async () => {
  let days = 3650
  const w = makeWorld({ cloud: false })
  const core = createAttestations({ ...w.deps, retention: () => days })
  const first = await core.attest(person('ben'), { shareId: 'plan', note: 'Kept ten years.' })
  days = 730
  w.tick(DAY)
  const second = await core.attest(person('ben'), { shareId: 'plan', note: 'Kept two years now.' })
  assert.equal(second.attestation.expiresAt, first.attestation.expiresAt, 'the newer record leaves with the older one, not before')
  // Kept for ever, then 730 days: the newer record is kept for ever too.
  const w2 = makeWorld({ cloud: false })
  days = null
  const core2 = createAttestations({ ...w2.deps, retention: () => days })
  await core2.attest(person('ben'), { shareId: 'plan', note: 'For ever.' })
  days = 730
  const after = await core2.attest(person('ben'), { shareId: 'plan', note: 'Two years?' })
  assert.equal(after.attestation.expiresAt, null)
  // Longer retention later: the newer record takes its own, later expiry.
  const w3 = makeWorld({ cloud: false })
  days = 730
  const core3 = createAttestations({ ...w3.deps, retention: () => days })
  const short = await core3.attest(person('ben'), { shareId: 'plan', note: 'Two years.' })
  days = 3650
  const long = await core3.attest(person('ben'), { shareId: 'plan', note: 'Ten years.' })
  assert.ok(new Date(long.attestation.expiresAt) > new Date(short.attestation.expiresAt))
  const rows = await w3.store.allForSlate('s-plan')
  assert.equal(new Date(rows[1].previousExpiresAt).toISOString(), short.attestation.expiresAt)
})

test('Reviewed own change counts every save since the last sign-off, the newest included (more than 20,000)', async () => {
  const w = makeWorld()
  w.events.length = 0
  for (let r = 1; r <= 20_500; r += 1) w.events.push({ slateId: 's-plan', revision: r, actor: { kind: 'person', userId: 'ben' } })
  w.events.push({ slateId: 's-plan', revision: 20_501, actor: { kind: 'agent', userId: 'ana', tokenId: 't1' } })
  w.slates.get('plan').revision = 20_501
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Busy slate.' })
  assert.equal(attestation.selfReview, true, "the reviewer's own agent saved last")
  assert.deepEqual(attestation.changedBy.map((p) => [p.name, Boolean(p.agent)]).sort(), [['Ana Lima', true], ['Ben Ode', false]])
  assert.deepEqual(slateChangersPipeline('s', { after: 1, upto: 9 })[0], { $match: { slateId: 's', revision: { $gt: 1, $lte: 9 } } })
})

// ------------------------------------------------ whether the reviewer changed the slate: yes, no, could not be confirmed

// The slate's saves after its first sign-off (by Ben, at revision 3), then what the next one, by the same person, says.
async function nextSignOff(saves, { by = 'ben', input = {}, revision = 3 + saves.length } = {}) {
  const w = makeWorld()
  await w.core.attest(person(by), { shareId: 'plan', note: 'The first one.' })
  saves.forEach((actor, i) => actor && w.events.push({ slateId: 's-plan', revision: 4 + i, source: actor.source ?? (actor.kind === 'agent' ? 'operations' : 'autosave'), actor: (({ source: _source, ...rest }) => rest)(actor) }))
  w.slates.get('plan').revision = revision
  const attest = () => w.core.attest(person(by), { shareId: 'plan', note: 'The next one.', ...input })
  return { w, attest }
}
const ANA = { kind: 'person', userId: 'ana' }
const BEN = { kind: 'person', userId: 'ben' }
const ANAS_AGENT = { kind: 'agent', userId: 'ana', tokenId: 't1' }
const SERVER = { kind: 'system', userId: null, source: 'migration' }

for (const [title, saves, ownChange, revision] of [
  ['the log names the reviewer', [ANA, BEN], 'yes'],
  ["the log names the reviewer's agent", [{ kind: 'agent', userId: 'ben', tokenId: 't2' }], 'yes'],
  ['another person saved: their page may have carried the reviewer\'s change', [ANA], 'unconfirmed'],
  ['their page passed on what it calls a teammate\'s change', [{ ...BEN, passedOn: true }], 'yes'],
  ['a guest with no account saved', [{ kind: 'guest', userId: null }], 'unconfirmed'],
  ['a guest with an account saved', [{ kind: 'guest', userId: 'gus' }], 'unconfirmed'],
  ['another person saved, and an agent', [ANAS_AGENT, ANA], 'unconfirmed'],
  ['a save has no row in the log', [ANAS_AGENT, null, ANAS_AGENT], 'unconfirmed'],
  ['every row is missing', [null], 'unconfirmed'],
  ['a kind of actor this code does not know saved', [{ kind: 'something-new', userId: 'ana' }], 'unconfirmed'],
  ['a kind of save nobody has listed, like a listed one in all else', [{ ...ANAS_AGENT, kind: 'something-new', source: 'operations' }], 'unconfirmed'],
  ['a kind of save nobody has listed, among listed ones', [ANAS_AGENT, { ...SERVER, kind: 'something-new' }, ANAS_AGENT], 'unconfirmed'],
  ...['agent:live:s1', 'cards:linear'].map((tokenId) => [`the log names the reviewer, also through ${tokenId}`, [{ kind: 'agent', userId: 'ben', tokenId }], 'yes']),
  ['the slate went back to an earlier revision', [], 'unconfirmed', 2],
  ['the slate has no revision', [], 'unconfirmed', undefined],
  ['only an agent and the server saved', [ANAS_AGENT, SERVER], 'no'],
  ['someone else\'s agent, through their own chat and conversation', [{ ...ANAS_AGENT, tokenId: 'chat:c1' }, { ...ANAS_AGENT, tokenId: 'session:c1' }, { ...ANAS_AGENT, source: 'settings' }], 'no'],
  ...['cards:linear', 'agent:live:s1', 'agent:slatebox:t1', 'recipe:r1', 'connector:slack:ana', 'something-new:1', undefined]
    .map((tokenId) => [`an agent that may pass on other people's work saved (${tokenId})`, [{ ...ANAS_AGENT, tokenId }], 'unconfirmed']),
  ...['copy', 'import', 'library', 'mermaid', 'workshop', 'restore', 'reveal', 'exercise', 'brand', 'undo', 'something-new', undefined]
    .map((source) => [`an agent brought something in (${source})`, [{ kind: 'agent', userId: 'ana', tokenId: 't1', source: source ?? 'none' }], 'unconfirmed']),
  ['an agent of nobody known saved', [{ kind: 'agent', userId: null, tokenId: 't1' }], 'unconfirmed'],
  ['the server saved something that is not its own upkeep', [{ ...SERVER, source: 'learn-publish' }], 'unconfirmed'],
  ['nothing changed', [], 'no'],
]) {
  test(`own change is '${ownChange}': ${title}`, async () => {
    const { w, attest } = await nextSignOff(saves)
    if (revision !== undefined || title.includes('no revision')) w.slates.get('plan').revision = revision
    assert.equal((await w.core.list(person('ben'), { shareId: 'plan' })).current.ownChange, ownChange, 'Mark as reviewed knows before')
    const { attestation } = await attest()
    assert.equal(attestation.ownChange, ownChange)
    assert.equal(attestation.selfReview, ownChange === 'yes')
    assert.equal(w.recorded.at(-1).details.ownChange, ownChange)
    assert.equal('statement' in attestation, false, 'nobody made one')
  })
}

test('a first sign-off says no only when the log goes back to a creation from nothing', async () => {
  for (const [title, sources, ownChange] of [
    ['created by an agent', ['create', 'operations'], 'no'],
    ['there before the log: the first row is a save', ['operations', 'operations'], 'unconfirmed'],
    ['a copy', ['copy', 'operations'], 'unconfirmed'],
    ['a creation that is not the first row', ['operations', 'create'], 'unconfirmed'],
  ]) {
    const w = makeWorld()
    w.events.length = 0
    sources.forEach((source, i) => w.events.push({ slateId: 's-plan', revision: i + 1, source, actor: ANAS_AGENT }))
    w.slates.get('plan').revision = sources.length
    assert.equal((await w.core.attest(person('ben'), { shareId: 'plan', note: 'The first one.' })).attestation.ownChange, ownChange, title)
  }
})

test('beside our own no, a statement is not kept', async () => {
  const { attestation } = await (await nextSignOff([ANAS_AGENT], { input: { noChanges: true } })).attest()
  assert.deepEqual([attestation.ownChange, 'statement' in attestation], ['no', false])
})

test('a slate\'s place in a trail stays out of what is signed off, and is sealed beside it: a changed place is no quiet slate', async () => {
  const w = makeWorld()
  const plan = w.slates.get('plan')
  const attest = async () => (await w.core.attest(person('ben'), { shareId: 'plan', note: 'Read it.' })).attestation.ownChange
  // each step: one save by Ana's agent, made on the server, or none
  const saved = () => { plan.revision += 1; w.events.push({ slateId: 's-plan', revision: plan.revision, source: 'operations', actor: { kind: 'agent', userId: 'ana', tokenId: 't1' } }) }
  await attest()
  const first = w.attestationsCol.rows.at(-1)
  assert.equal(first.placeHash, '')
  saved()
  assert.equal(await attest(), 'no', 'no place then, and none now')
  plan.options.up = { shareId: 'above-this-one' }
  assert.equal(await attest(), 'unconfirmed', 'given one, past the save log')
  const row = w.attestationsCol.rows.at(-1)
  assert.match(row.placeHash, /^[0-9a-f]{64}$/)
  assert.equal(row.contentHash, w.attestationsCol.rows.at(-2).contentHash, 'the content is the same')
  assert.equal(JSON.stringify(row).includes('above-this-one'), false, 'the address of the slate above is in no part of the record')
  assert.equal(await attest(), 'no', 'nothing at all changed since')
  plan.options.level = 'component'
  assert.equal(await attest(), 'unconfirmed', 'its level')
  delete plan.options.up
  delete plan.options.level
  saved()
  assert.equal(await attest(), 'unconfirmed', 'taken away')
  saved()
  assert.equal(await attest(), 'no')
})

test('the content moved with no revision for it: could not be confirmed', async () => {
  const { w, attest } = await nextSignOff([])
  w.slates.get('plan').nodes.push(note('z', 'Written past the log'))
  assert.equal((await attest()).attestation.ownChange, 'unconfirmed')
})

test('a reviewer past the fiftieth name is still named', async () => {
  const saves = [...Array.from({ length: 60 }, (_, i) => ({ kind: 'person', userId: `p${i}` })), BEN]
  const { attestation } = await (await nextSignOff(saves)).attest()
  assert.equal(attestation.ownChange, 'yes')
  assert.equal(attestation.selfReview, true)
  assert.equal(attestation.changedBy.length, 50)
})

test('the reviewer\'s statement: sealed as theirs, never turned into our no, refused where the log names them', async () => {
  const { w, attest } = await nextSignOff([ANA], { input: { noChanges: true } })
  assert.equal((await w.core.list(person('ben'), { shareId: 'plan' })).current.statement, NO_CHANGES_SINCE_LAST)
  const { attestation } = await attest()
  assert.equal(attestation.statement, 'I made no changes since the last sign-off.')
  assert.equal(attestation.ownChange, 'unconfirmed')
  const built = buildEntry({ ...w.recorded.at(-1), scope: 'org', at: new Date(), actor: BEN, via: 'app' })
  assert.deepEqual([built.details.ownChange, built.details.statedNoChanges], ['unconfirmed', true], 'the activity log keeps both')
  // Sealed: neither the answer nor the statement can be changed or taken out unseen.
  const rows = await w.store.allForSlate('s-plan')
  assert.equal(verifyRecords(rows, { now: w.deps.now() }).ok, true)
  for (const change of [{ ownChange: 'no' }, { statement: undefined }, { statement: 'I changed it.' }]) {
    const edited = structuredClone(rows)
    Object.assign(edited[1].reviewer, change)
    assert.equal(verifyRecords(edited, { now: w.deps.now() }).ok, false, JSON.stringify(change))
  }
  // Named in the log: no statement, and no record either.
  const own = await nextSignOff([BEN], { input: { noChanges: true } })
  await assert.rejects(own.attest(), { status: 409, code: 'own_change_logged' })
  assert.equal(own.w.attestationsCol.rows.length, 1)
})

test('a first sign-off\'s statement is about the whole slate, and only who may sign off is told what theirs would say', async () => {
  const w = makeWorld()
  assert.deepEqual((({ ownChange, statement }) => ({ ownChange, statement }))((await w.core.list(person('noname'), { shareId: 'plan' })).current), { ownChange: 'unconfirmed', statement: NO_CHANGES_FIRST })
  assert.equal((await w.core.attest(person('noname'), { shareId: 'plan', note: 'All of it.', noChanges: true })).attestation.statement, 'I made no changes to this slate.')
  const agent = await w.core.list({ kind: 'agent', tokenId: 'tok-read', userId: 'ana' }, { shareId: 'plan' })
  assert.equal('ownChange' in agent.current, false)
  assert.equal(agent.attestations[0].ownChange, 'unconfirmed', 'an agent reads the same answer in the record')
  assert.equal(agent.attestations[0].statement, NO_CHANGES_FIRST)
})

test('a sign-off with a Chinese name: its paper shows the name, and nothing that is sealed or checked has changed', async () => {
  const w = makeWorld()
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  Object.assign(w.deps, { render: async () => ({ png, width: 1, height: 1 }), pdf: attestationPdf })
  w.users.get('ben').profile = { firstName: '小明', lastName: '王' }
  Object.assign(w.slates.get('plan').options, { name: '付款流程' })
  w.slates.get('plan').nodes[0].options.text = '我已检查'
  await w.core.attest(person('ben'), { shareId: 'plan', note: '我已检查付款流程，所有步骤都正确。' })
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: '退款 ✓' })
  const parts = readZip((await w.core.bundleFor(person('ana'), attestation.attestationId)).bytes)
  const row = await w.store.byId(attestation.attestationId)
  // the sums as they were before a paper could show these letters: the slate, the record, its history, the text beside them, the chain
  // (Restated: a record keeps now whether notes were hidden from its signer (notesHidden), so the record, its history and its
  // own sum are new; the slate and the text beside them are what they were.)
  assert.deepEqual(['slate.json', 'record.json', 'review-history.json', 'README.txt'].map((name) => sha(parts.get(name)())).concat(row.contentHash, row.entryHash), [
    '4f7c2970ac21fed0bb3f88e2fff5f5f9194f146946e23e49c4439c49f962a315', '8e133018b6cec91545a8f9ecf138e92210a42ef9e74d9176fdbf57f361b8c117',
    '86d1d04e1d3ad00de3d85658ee32e447cd06aa63c82a730a1344e3b1280fa3a9', 'a1c699367a5ba681583201e709f7631fe95c8a14a01c13bdca5ee462dcaaca8f',
    '4f7c2970ac21fed0bb3f88e2fff5f5f9194f146946e23e49c4439c49f962a315', '70c80e2093976a8cda396dfe34fcf7123586d8c0d457dfebbc75f9083e8dda8c',
  ])
  const words = await drawnWords(parts.get('report.pdf')())
  for (const word of ['付款流程', '小明王', '退款✓', row.contentHash]) assert.ok(words.includes(word), `${word}: ${words}`)
  assert.ok(!words.includes('?'))
})

test('the PDF, the check page, the bundle and the public page all give the same answer, and the statement as theirs', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  for (const [saves, input, ownChange] of [[[ANA], { noChanges: true }, 'unconfirmed'], [[ANAS_AGENT], {}, 'no']]) {
    const { w, attest } = await nextSignOff(saves, { input })
    const { attestation } = await attest()
    const words = ownChangeWords(attestation)
    assert.match(words, ownChange === 'no' ? /^No\. The person who signed off did not change what is on the slate since its last sign-off\.$/ : /^Could not be confirmed\. .* what is on the slate since its last sign-off\.$/)
    const pdf = (await pdfWords(await attestationPdf(attestation, { png, width: 1, height: 1 }))).join(' ')
    const publicPart = await w.core.get({ kind: 'guest' }, { attestationId: attestation.attestationId })
    assert.equal(publicPart.access, 'public')
    assert.equal(publicPart.ownChange, ownChange)
    const html = verifyPage(publicPart, { nonce: 'n' })
    const parts = readZip((await w.core.bundleFor(person('ben'), attestation.attestationId)).bytes)
    const readme = parts.get('README.txt')().toString()
    assert.equal(JSON.parse(parts.get('record.json')().toString()).ownChange, ownChange)
    assert.equal(JSON.parse(parts.get('review-history.json')().toString()).at(-1).ownChange, ownChange)
    for (const [where, text] of [['pdf', pdf], ['check page', html], ['readme', readme]]) {
      assert.ok(text.includes(words), `${where}: ${text}`)
      assert.equal(text.includes(NO_CHANGES_SINCE_LAST), Boolean(input.noChanges), where)
      assert.equal(text.includes(STATEMENT_NOTE), Boolean(input.noChanges), where)
    }
  }
})

test('own change in words: on a first sign-off about the whole slate, later since the last one, and nothing on a record that does not say', () => {
  assert.equal(ownChangeWords({ ownChange: 'no', seq: 1 }), 'No. The person who signed off did not change what is on the slate.')
  assert.equal(ownChangeWords({ ownChange: 'no', seq: 2 }), 'No. The person who signed off did not change what is on the slate since its last sign-off.')
  assert.equal(ownChangeWords({ seq: 2 }), null)
})

test('who saved: others may be missing wherever a person saved; an earlier record reads as it did', async () => {
  const { attestation } = await (await nextSignOff([ANA, { kind: 'guest', userId: null }])).attest()
  assert.deepEqual(saversWords(attestation), { label: 'Saved since the last sign-off by', text: 'A guest, Ana Lima. Others may have made changes too.' })
  assert.deepEqual(saversWords((await (await nextSignOff([ANAS_AGENT])).attest()).attestation), { label: 'Changed since the last sign-off by', text: "Ana Lima's agent" })
  assert.deepEqual(saversWords((await (await nextSignOff([ANAS_AGENT, null, ANAS_AGENT])).attest()).attestation), { label: 'Saved since the last sign-off by', text: "Ana Lima's agent. Others may have made changes too." }, 'a lost row, only agents named')
  assert.match(unconfirmedNotice(attestation), /could not be confirmed whether you changed what is on this slate\.$/)
  // A record from before: nothing new is said about it, and its hash still checks out.
  const w = makeWorld()
  await w.core.attest(person('ben'), { shareId: 'plan', note: 'Before.' })
  const [row] = w.attestationsCol.rows
  row.reviewer = { userId: 'ben', name: 'Ben Ode' }
  Object.assign(row, { selfReview: false, changedBy: [{ userId: 'ana', name: 'Ana Lima' }] })
  row.entryHash = recordHash(row)
  row.chain = chainOf(row.previous, row.entryHash)
  const before = w.core.view(row, { full: true })
  assert.equal(verifyRecords([row], { now: w.deps.now() }).ok, true)
  assert.equal('ownChange' in before || 'statement' in before, false)
  assert.deepEqual(saversWords(before), { label: 'Changed since the last sign-off by', text: 'Ana Lima' })
  assert.equal(unconfirmedNotice(before), null)
  assert.ok(!verifyPage({ ...before, access: 'full' }, { nonce: 'n' }).includes('Own change'))
})

test('a stored version that no longer matches its hash is never drawn or handed out', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'One.' })
  const stored = w.attestationsCol.rows.find((r) => r._id === attestation.attestationId)
  stored.content = stored.content.replace('Web app', 'Other app')
  for (const file of ['slate.json', 'picture.png', 'report.pdf', 'evidence.zip']) {
    const url = new URL(attestation.downloads[file])
    await assert.rejects(w.core.download(attestation.attestationId, file, Object.fromEntries(url.searchParams)), { status: 409, code: 'content_mismatch' }, file)
  }
  await assert.rejects(w.core.bundleFor(person('ben'), attestation.attestationId), { status: 409, code: 'content_mismatch' })
  await assert.rejects(w.core.content(person('ben'), attestation.attestationId), { status: 409, code: 'content_mismatch' })
})

test("an older version's files are for editors and the team; a reader gets the current version's; the check page shows a public slate's records only when it was public at sign-off", async () => {
  const w = makeWorld()
  const old = await w.core.attest(person('ben'), { shareId: 'plan', note: 'First, with a secret.' })
  w.slates.get('plan').nodes.push(note('c', 'Removed the secret'))
  w.slates.get('plan').revision = 4
  const now = await w.core.attest(person('ben'), { shareId: 'plan', note: 'Cleaned up.' })
  // cy reads the slate from another team: the current version's files, not the older one's.
  const listed = await w.core.list(person('cy'), { shareId: 'plan' })
  const byId = new Map(listed.attestations.map((a) => [a.attestationId, a]))
  assert.ok(byId.get(now.attestation.attestationId).downloads)
  assert.equal('downloads' in byId.get(old.attestation.attestationId), false)
  assert.equal(byId.get(old.attestation.attestationId).note, 'First, with a secret.', 'a reader still reads the notes')
  await assert.rejects(w.core.content(person('cy'), old.attestation.attestationId), { status: 403 })
  await assert.rejects(w.core.bundleFor(person('cy'), old.attestation.attestationId), { status: 403 })
  assert.ok(await w.core.content(person('cy'), now.attestation.attestationId))
  const cyGet = await w.core.get(person('cy'), { attestationId: old.attestation.attestationId })
  assert.equal(cyGet.access, 'full')
  assert.equal('downloads' in cyGet, false)
  // noname reads it from the same team, and ana edits it: every version's files.
  for (const who of ['noname', 'ana']) {
    const all = await w.core.list(person(who), { shareId: 'plan' })
    assert.ok(all.attestations.every((a) => a.downloads), who)
    assert.ok(await w.core.content(person(who), old.attestation.attestationId), who)
  }
  // The slate is made public later: a visitor still reads only the public part of the versions
  // signed off while it was private.
  w.slates.get('plan').options.isPublic = true
  const visitor = await w.core.get(principalFromVisitor('9.9.9.9'), { attestationId: old.attestation.attestationId })
  assert.equal(visitor.access, 'public')
  for (const hidden of ['note', 'downloads', 'name']) assert.equal(hidden in visitor, false, hidden)
  // Signed off while public: the visitor reads all of it, while the slate stays public.
  const open = await w.core.attest(person('ben'), { shareId: 'pub', note: 'Public review.' })
  assert.equal((await w.core.get(principalFromVisitor(null), { attestationId: open.attestation.attestationId })).access, 'full')
  w.slates.get('pub').options.isPublic = false
  assert.equal((await w.core.get(principalFromVisitor(null), { attestationId: open.attestation.attestationId })).access, 'public')
})

test('the check page and its JSON never know who reads them: a signed-in reader gets the public part', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Secret review words.' })
  const routes = new Map()
  const app = { get: (path, handler) => routes.set(path, handler) }
  mountAttestationRoutes(app, { attestations: w.core, addressOf: () => '1.2.3.4', budget: createBudget(), nonce: () => 'n0nce' })
  const call = async (path, params, req = {}) => {
    const res = { headers: {}, statusCode: 0, body: null }
    Object.assign(res, {
      setHeader: (k, v) => { res.headers[k] = v },
      set: (h) => Object.assign(res.headers, h),
      status: (code) => { res.statusCode = code; return res },
      json: (body) => { res.body = body; return res },
      send: (body) => { res.body = body; return res },
      type: () => res,
    })
    await routes.get(path)({ params, query: {}, headers: {}, ...req }, res)
    return res
  }
  // Ana can edit the slate and is signed in (her login token in the request): the route still
  // answers the public part, as Meteor's login lives in the browser, not in a cookie.
  const signedIn = { headers: { cookie: 'meteor_login_token=abc', authorization: 'Bearer abc' } }
  const json = await call('/verify/:id.json', { id: attestation.attestationId }, signedIn)
  assert.equal(json.statusCode, 200)
  assert.equal(json.body.access, 'public')
  for (const hidden of ['note', 'downloads', 'name', 'sources']) assert.equal(hidden in json.body, false, hidden)
  const page = await call('/verify/:id', { id: attestation.attestationId }, signedIn)
  assert.equal(page.statusCode, 200)
  assert.ok(!page.body.includes('Secret review words'))
  assert.equal((await call('/verify/:id.json', { id: 'nope' })).statusCode, 404)
  // the download address works in a browser with no session, for as long as the person it was made for has the files
  const at = new URL(attestation.downloads['slate.json'])
  const download = () => call('/attestations/:id/:file', { id: attestation.attestationId, file: 'slate.json' }, { query: Object.fromEntries(at.searchParams) })
  assert.equal(sha((await download()).body), attestation.contentHash)
  delete w.access.plan.ana
  assert.equal((await download()).statusCode, 404)
  assert.match(readFileSync(new URL('../web/app/server/attestations/meteor.js', import.meta.url), 'utf8'), /loadUser: \(userId\) => [^\n]*isDisabled: 1/)
})

// ------------------------------------------------------------------ reading

test('anyone with the id reads the public part; someone who can open the slate reads the note and the downloads', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Secret review words.' })
  const visitor = await w.core.get(principalFromVisitor('1.2.3.4'), { attestationId: attestation.attestationId })
  assert.equal(visitor.access, 'public')
  assert.equal(visitor.contentHash, attestation.contentHash)
  assert.equal(visitor.reviewer.name, 'Ana Lima')
  assert.equal(visitor.chainOk, true)
  for (const hidden of ['note', 'name', 'sources', 'downloads', 'shareId']) assert.equal(hidden in visitor, false, hidden)
  const reader = await w.core.get(person('cy'), { attestationId: attestation.attestationId })
  assert.equal(reader.access, 'full')
  assert.equal(reader.note, 'Secret review words.')
  const agent = await w.core.get({ kind: 'agent', userId: 'ana', tokenId: 'tok-read' }, { attestationId: attestation.attestationId })
  assert.equal(agent.access, 'full')
  const stranger = await w.core.get(person('gus-not-on-slate'), { attestationId: attestation.attestationId })
  assert.equal(stranger.access, 'public')
  await assert.rejects(w.core.get(null, { attestationId: 'bad id!' }), { status: 404 })
  await assert.rejects(w.core.list(person('nobody'), { shareId: 'plan' }), { status: 404 })
  // The public page shows the hash, the reviewer and the date, and not the note.
  const html = verifyPage(visitor, { nonce: 'abc123' })
  assert.ok(html.includes(attestation.contentHash) && html.includes('Ana Lima') && html.includes('nonce="abc123"'))
  assert.ok(!html.includes('Secret review words'))
  assert.match(verifyHeaders('abc123')['Content-Security-Policy'], /script-src 'nonce-abc123'; connect-src 'none'/)
  // A proxy's script loader (Cloudflare Rocket Loader) must leave the page's own script alone.
  assert.ok(html.includes('<script nonce="abc123" data-cfasync="false">'))
  assert.match(verifyHeaders('abc123')['Cache-Control'], /no-transform/)
  // Markup in a note is shown as text.
  const marked = await w.core.attest(person('ana'), { shareId: 'plan', note: '<script>alert(1)</script> fine' })
  assert.ok(!verifyPage({ ...marked.attestation, access: 'full' }, { nonce: 'n' }).includes('<script>alert'))
})

test('a public slate\'s records are read in full by anyone', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'pub', note: 'Public review.' })
  assert.equal((await w.core.get(principalFromVisitor(null), { attestationId: attestation.attestationId })).note, 'Public review.')
})

test('downloads are signed for an hour; the bundle holds the PDF, the JSON, the picture, the record and the history', async () => {
  const w = makeWorld()
  await w.core.attest(person('ben'), { shareId: 'plan', note: 'One.' })
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'Two.' })
  const url = new URL(attestation.downloads['slate.json'])
  const [, , id, file] = url.pathname.split('/')
  const params = Object.fromEntries(url.searchParams)
  const json = await w.core.download(id, file, params)
  assert.equal(sha(json.bytes), attestation.contentHash, 'shasum of the download is the record\'s hash')
  assert.match(json.fileName, /^payments-data-flow-signed-off-2026-11-30-slate\.json$/)
  await assert.rejects(w.core.download(id, 'report.pdf', params), { status: 403 }, 'a signature is for one file')
  await assert.rejects(w.core.download(id, file, { ...params, sig: params.sig.slice(0, -2) + 'xx' }), { status: 403 })
  w.tick(61 * 60 * 1000)
  await assert.rejects(w.core.download(id, file, params), { status: 403 }, 'expired')
  const bundle = await w.core.bundleFor(person('cy'), attestation.attestationId)
  assert.equal(bundle.mimeType, 'application/zip')
  assert.equal(bundle.effectiveAt, attestation.reviewedAt)
  assert.match(bundle.description, /signed off by Ben Ode on 2026-11-30\. SHA-256 [0-9a-f]{64}/)
  const parts = readZip(bundle.bytes)
  assert.deepEqual([...parts.keys()], ['README.txt', 'report.pdf', 'slate.json', 'picture.png', 'record.json', 'review-history.json'])
  assert.equal(sha(parts.get('slate.json')()), attestation.contentHash)
  const history = JSON.parse(parts.get('review-history.json')().toString())
  assert.deepEqual(history.map((r) => r.note), ['One.', 'Two.'])
  assert.ok(parts.get('README.txt')().toString().includes(attestation.verifyUrl))
  await assert.rejects(w.core.bundleFor(person('nobody'), attestation.attestationId), { status: 404 })
  await assert.rejects(w.core.bundleFor(principalFromVisitor(null), attestation.attestationId), { status: 404 })
})

test('a download address asks again whether the person it was made for may have the files', async () => {
  const get = (w, attestation, more = {}) => {
    const url = new URL(attestation.downloads['slate.json'])
    return w.core.download(attestation.attestationId, 'slate.json', { ...Object.fromEntries(url.searchParams), ...more })
  }
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'One.' })
  const ana = await w.core.get(person('ana'), { attestationId: attestation.attestationId })
  const listed = (await w.core.list(person('ana'), { shareId: 'plan' })).attestations[0]
  const byToken = await w.core.get({ kind: 'agent', userId: 'ana', tokenId: 'tok-read', tokenName: 'Bot' }, { attestationId: attestation.attestationId })
  for (const one of [attestation, ana, listed, byToken]) assert.equal(sha((await get(w, one)).bytes), attestation.contentHash)
  await assert.rejects(get(w, attestation, { for: 'ana' }), { status: 403 }, 'made for one person')
  await assert.rejects(get(w, attestation, { for: undefined }), { status: 403 })
  await assert.rejects(get(w, attestation, { for: ['ben'] }), { status: 403 })
  delete w.access.plan.ben
  await assert.rejects(get(w, attestation), { status: 404 })
  for (const one of [ana, listed, byToken]) assert.ok(await get(w, one))
  w.users.get('ana').isDisabled = true
  for (const one of [ana, listed, byToken]) await assert.rejects(get(w, one), { status: 404 }, 'an account that is turned off')
  // still able to open the slate, no longer able to have an older version's files
  w.access.plan.ben = 'read'
  w.users.get('ben').orgId = 'other'
  assert.ok(await get(w, attestation), 'the slate as it is now')
  w.slates.get('plan').nodes[0].options.text = 'Changed'
  await assert.rejects(get(w, attestation), { status: 403, message: /older/ })
})

test('a public record\'s addresses are open to anyone while the slate is public', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'pub', note: 'Public review.' })
  const visitor = await w.core.get(principalFromVisitor(null), { attestationId: attestation.attestationId })
  const open = (record) => w.core.download(attestation.attestationId, 'slate.json', Object.fromEntries(new URL(record.downloads['slate.json']).searchParams))
  assert.equal(new URL(visitor.downloads['slate.json']).searchParams.has('for'), false)
  assert.ok(await open(visitor))
  delete w.access.pub.ben
  assert.ok(await open(attestation), 'as open to them as to anyone')
  w.slates.get('pub').options.isPublic = false
  for (const record of [visitor, attestation]) await assert.rejects(open(record), { status: 404 })
})

test('a deleted slate\'s records stay checkable without the frozen JSON', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'One.' })
  await w.store.dropContent(['s-plan'])
  w.slates.delete('plan')
  const record = await w.core.get(principalFromVisitor(null), { attestationId: attestation.attestationId })
  assert.equal(record.slateDeleted, true)
  assert.equal(record.chainOk, true, 'dropping the content leaves the chain unbroken')
  const url = new URL(attestation.downloads['slate.json'])
  await assert.rejects(w.core.download(attestation.attestationId, 'slate.json', Object.fromEntries(url.searchParams)), { status: 410 })
})

test('records are kept at least 24 months: Cloud 730 days; a self-hosted server 730 or more, or for ever', async () => {
  assert.equal(retentionDays({ cloud: true, settings: { attestations: { retentionDays: 0 } } }), 730)
  assert.equal(retentionDays({ cloud: false, settings: {} }), 730)
  assert.equal(retentionDays({ cloud: false, settings: { attestations: { retentionDays: 30 } } }), 730)
  assert.equal(retentionDays({ cloud: false, settings: { attestations: { retentionDays: 3650 } } }), 3650)
  assert.equal(retentionDays({ cloud: false, settings: { attestations: { retentionDays: 0 } } }), null)
  // The self-hosted container's setting, SLATEBOX_REVIEW_RETENTION_DAYS.
  assert.ok(SETTINGS.includes('SLATEBOX_REVIEW_RETENTION_DAYS'))
  assert.deepEqual(reviewRetention(undefined), { days: 730 })
  assert.deepEqual(reviewRetention('0'), { days: 0 })
  assert.deepEqual(reviewRetention('1095'), { days: 1095 })
  assert.match(reviewRetention('365').problem, /at least 730/)
  assert.match(reviewRetention('two years').problem, /whole number/)
})

test('the store\'s indexes: one record per seq per slate, and records leave by their expiry', async () => {
  const made = []
  const col = { createIndex: async (spec, options) => made.push([spec, options]) }
  const keys = fakeCollection()
  await ensureAttestationIndexes({ attestations: col, keys })
  assert.deepEqual(made[0], [{ slateId: 1, seq: 1 }, { unique: true }])
  assert.deepEqual(made[2], [{ expiresAt: 1 }, { expireAfterSeconds: 0 }])
  assert.equal(keys.rows[0]._id, 'downloads')
  assert.equal(keys.rows[0].key.length, 64)
})

// Restated (agent parity, 2026-11-30): a person's agent reads sign-offs too (list and get) (slates:read, its own MCP tools, the same
// reading rules as the person: core.get above); signing off and restoring security stay a person's, in the app.
test('the registry: people sign off in the app; reading sign-offs is on /api/v1 and MCP for their agents too', () => {
  const registry = createAppRegistry()
  assert.deepEqual(registry.get('slates.attest').principals, ['person'])
  assert.deepEqual(registry.get('attestations.restoreSecurity').principals, ['person'])
  for (const id of ['slates.attest', 'attestations.restoreSecurity', 'attestations.content']) {
    assert.equal(registry.get(id).mounts.http, null, id)
    assert.ok(!registry.get(id).principals.includes('agent'), id)
  }
  // (a token reads a version's bytes from its record's downloads['slate.json'], not attestations.content)
  const routes = { 'attestations.list': '/slates/{shareId}/attestations', 'attestations.get': '/attestations/{attestationId}' }
  for (const [id, path] of Object.entries(routes)) {
    const action = registry.get(id)
    assert.deepEqual([action.mounts.http.method, action.mounts.http.path, action.scope, action.readOnly], ['GET', path, 'slates:read', true], id)
    assert.deepEqual(action.principals, ['person', 'guest', 'agent'], id)
    assert.equal(action.toolset, 'signoffs', `${id}: a tool of its own, not a line of exec's description`)
  }
})

test('an agent reads sign-offs over HTTP with slates:read; without it, refused before anything is read', async (t) => {
  const asked = []
  const registry = createAppRegistry({ deps: { attestations: { list: async (p, i) => { asked.push([p.kind, i.shareId]); return { shareId: i.shareId, current: { revision: 3, contentHash: 'a'.repeat(64), reviewed: true }, chain: { ok: true }, attestations: [] } } } } })
  let who = { kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['slates:read'] }
  const { serve } = await import('./action-test-stores.mjs')
  const call = await serve(t, registry, async () => who)
  const read = await call('/api/v1/slates/plan/attestations', { token: 'x' })
  assert.deepEqual([read.status, read.body.current.reviewed], [200, true])
  assert.deepEqual(asked, [['agent', 'plan']])
  who = { ...who, scopes: ['projects:read'] }
  const refused = await call('/api/v1/slates/plan/attestations', { token: 'x' })
  assert.deepEqual([refused.status, refused.body.error.code], [403, 'insufficient_scope'])
  assert.equal(asked.length, 1)
})

// ------------------------------------------------------------------ the picture and the PDF

test('the picture of a version fades a note\'s box, edge and words each by their own opacity, as the canvas does', () => {
  const drawn = (look) => {
    const { svg } = slateSvg({ nodes: [note('x', 'Words', { width: 200, height: 80, borderWidth: 2, ...look })] })
    return [/ fill-opacity="([^"]*)" stroke=/, / stroke-opacity="([^"]*)" stroke-width="2"/, /<text [^>]* fill-opacity="([^"]*)"[^>]*><tspan[^>]*>Words/].map((at) => Number(at.exec(svg)[1]))
  }
  assert.deepEqual(drawn({}), [1, 1, 1])
  assert.deepEqual(drawn({ opacity: 0 }), [0, 0, 1], 'a plain text note')
  assert.deepEqual(drawn({ opacity: 0.5, borderOpacity: 0.5, textOpacity: 0.3 }), [0.5, 0.25, 0.3])
})

test('the server draws the version itself: an SVG with no outside address, a real PNG and a two-page PDF', async () => {
  const slate = applyPlanToJSON({ options: { name: 't' }, nodes: [] }, { message: 'x', operations: [
    { kind: 'add_nodes', count: 1, ids: ['a'], shape: 'rectangle', text: 'Web <app> & "API"', x: 5000, y: 5000, width: 160, height: 80 },
    { kind: 'add_nodes', count: 1, ids: ['b'], shape: 'ellipse', text: 'DB', x: 5300, y: 5000, width: 120, height: 80 },
    { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b'] }, ids: ['a->b'], style: { label: 'SQL' } },
  ] }, { userMessage: 'x', requireMatches: true }).slate
  slate.nodes.push(note('img', '', { image: 'https://tracker.example/pixel.png' }))
  const { svg, width, height } = slateSvg(slate, { footer: 'Signed off by Ana' })
  const long = 'Signed off by Proof Reviewer on 2026-11-30 · SHA-256 0b838f81fc7e50db… · https://test.slatebox.com/verify/MBSCKMjYZscQg7Dj3YYyncA4'
  assert.ok(slateSvg({ nodes: [note('x', 'tiny', { width: 40, height: 30 })] }, { footer: long }).width >= long.length * 8, 'the footer line fits')
  assert.ok(svg.includes('Web &lt;app&gt; &amp;') && svg.includes('&quot;API&quot;'), 'text is escaped')
  assert.ok(!svg.includes('<app>'))
  assert.ok(svg.includes('>SQL<'))
  assert.ok(!svg.includes('tracker.example'), 'a picture at an outside address is never fetched')
  assert.ok(!/href="(?!data:)/.test(svg))
  assert.ok(width > 0 && height > 0)
  const picture = await renderSvgToPng(svg, { timeoutMs: 20000 })
  assert.deepEqual([...picture.png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47])
  const record = { name: 'Payments – flow', reviewer: { name: 'Ana Lima' }, reviewedAt: '2026-11-30T10:00:00.000Z', note: 'Checked “everything”.\nSecond line ✓', selfReview: true, changedBy: [{ name: 'Ana Lima' }], sources: [{ url: 'https://github.com/a/b/commit/abcdef1', label: 'From a note' }], revision: 3, seq: 1, contentHash: 'f'.repeat(64), verifyUrl: 'https://app.example/verify/x' }
  const pdf = await attestationPdf(record, picture)
  const loaded = await PDFDocument.load(pdf)
  assert.equal(loaded.getPageCount(), 2)
  assert.equal(loaded.getCreationDate().toISOString(), '2026-11-30T10:00:00.000Z')
  assert.equal(pdfSafe('a – “b” ✓'), 'a - "b" ?')
})

// The lines as they were first made, by measuring one letter less at a time: what they must still be.
function linesByLetter(text, font, size, most) {
  const width = (line) => font.widthOfTextAtSize(line, size)
  return pdfSafe(text).split('\n').flatMap((paragraph) => {
    const out = []
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (width(line ? `${line} ${word}` : word) <= most) line = line ? `${line} ${word}` : word
      else {
        if (line) out.push(line)
        line = word
        while (width(line) > most && line.length > 1) {
          let cut = line.length - 1
          while (cut > 1 && width(line.slice(0, cut)) > most) cut -= 1
          out.push(line.slice(0, cut))
          line = line.slice(cut)
        }
      }
    }
    return [...out, line]
  })
}

test('the lines of a PDF are the ones measured letter by letter, empty lines included', async () => {
  const pdf = await PDFDocument.create()
  const fonts = await Promise.all([StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.Courier].map((name) => pdf.embedFont(name)))
  let seed = 7
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n
  const letters = 'abcdefghijklmnopqrstuvwxyzAVWTiljm.,-/_éÜß日本0123456789'
  const word = () => Array.from({ length: next(12) ? 1 + next(14) : 60 + next(90) }, () => letters[next(letters.length)]).join('')
  const texts = ['', '\n', 'one\n\n\ntwo\n', '  a  b  ', 'W', ...Array.from({ length: 30 }, () => Array.from({ length: next(25) }, () => word() + [' ', ' ', '  ', '\n', '\n\n'][next(5)]).join(''))]
  for (const text of texts) for (const font of fonts) for (const [size, most] of [[11, 504], [8.5, 492], [20, 60], [11, 5]])
    assert.deepEqual(pdfLines(text, font, size, most), linesByLetter(text, font, size, most))
})

test('a review note of thousands of letters without a space is measured a few times over, and is all in the PDF', async () => {
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
  const record = { name: 'Flow', reviewer: { name: 'Ana Lima' }, reviewedAt: '2026-11-30T10:00:00.000Z', revision: 3, seq: 1, contentHash: 'f'.repeat(64), verifyUrl: 'https://app.example/verify/x' }
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  for (const [letters, length] of [['abcdefghij', 4000], ['abcdefghij', 100_000], ['日本語の記録です。よし', 4000], ['日本語の記録です。よし', 20_000]]) {
    const note = letters.repeat(length / 10 + 1).slice(0, length)
    let measured = 0
    const lines = pdfLines(note, { widthOfTextAtSize: (line, size) => { measured += line.length; return font.widthOfTextAtSize(line, size) } }, 11, 504)
    assert.equal(lines.join(''), pdfSafe(note), 'every letter is there')
    assert.ok(measured < length * 20, `${measured} letters measured for ${length}`)
    // (drawn and unseen words apart: the unseen ones, over the letters of the server's own fonts, are the note as it was written)
    const words = await drawnWords(await attestationPdf({ ...record, note }, { png, width: 1, height: 1 }))
    assert.ok(words.includes(note))
    assert.ok(words.includes('Slateversion'), 'and what comes after it')
  }
})

test('a PDF holds at most 5,000 paragraphs of one text, and says where the rest is', async () => {
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
  const most = pdfLines('a\n'.repeat(4999) + 'a', font, 11, 504)
  assert.equal(most.length, 5000)
  assert.ok(most.every((line) => line === 'a'))
  const more = pdfLines('a\n'.repeat(20_000), font, 11, 504)
  assert.equal(more.length, 5001)
  assert.equal(more.at(-1), '(The rest is in the record itself.)')
  // and at most 120,000 letters of it
  const all = pdfLines('W'.repeat(120_000), font, 11, 504)
  assert.equal(all.join(''), 'W'.repeat(120_000))
  const long = pdfLines('W'.repeat(1_000_000), font, 11, 504)
  assert.deepEqual(long, [...all, '(The rest is in the record itself.)'])
})

test('the files of a signed-off version are always made: photos too large together are labelled boxes, and it says so', { timeout: 60_000 }, async () => {
  const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
  // nine photos of 5 megapixels, each its own
  const photo = async (i) => `data:image/jpeg;base64,${(await sharp({ create: { width: 2600, height: 1950, channels: 3, background: `rgb(${i * 20} 90 200)` } }).jpeg({ quality: 40 }).toBuffer()).toString('base64')}`
  const photos = await Promise.all(Array.from({ length: 9 }, (_, i) => photo(i)))
  const slate = (n) => ({ nodes: photos.slice(0, n).map((image, i) => ({ options: { id: `p${i}`, text: `Photo ${i}`, image, x: i * 220, y: 0, width: 200, height: 150 } })) })
  const drawn = []
  const draw = (svg) => { drawn.push(svg); return renderSvgToPng(svg, { timeoutMs: 30_000, maxInputBytes: 24 * 1024 * 1024, limitInputPixels: 20e6 }) }
  const few = await signedOffPicture(slate(2), 'Signed off by Ana', draw)
  assert.deepEqual([few.photosLeftOut, drawn.length, drawn[0].includes(PHOTOS_LEFT_OUT)], [undefined, 1, false])
  const many = await signedOffPicture(slate(9), 'Signed off by Ana', draw)
  assert.deepEqual([many.photosLeftOut, drawn.length], [true, 3])
  assert.ok(!drawn[2].includes('data:image') && drawn[2].includes('>Photo 8<') && drawn[2].includes(`>${PHOTOS_LEFT_OUT}<`) && drawn[2].includes('Signed off by Ana'))
  // any other failure is still one, and so is a picture with no photos in it that is too large
  await assert.rejects(signedOffPicture(slate(9), '', async () => { throw Object.assign(new Error('x'), { code: 'busy' }) }), { code: 'busy' })
  await assert.rejects(signedOffPicture({ nodes: [] }, '', async () => { throw Object.assign(new Error('x'), { code: 'too-large' }) }), { code: 'too-large' })
  // the bundle: all six files, the reason in plain words, and the signed JSON with its photos as it was
  const w = makeWorld()
  w.slates.set('plan', { ...w.slates.get('plan'), nodes: slate(9).nodes })
  w.deps.render = (doc, footer) => signedOffPicture(doc, footer, draw)
  w.deps.pdf = async (record, picture) => { const pdf = await attestationPdf(record, picture); assert.equal(picture.photosLeftOut, true); return pdf }
  const core = createAttestations(w.deps)
  const { attestation } = await core.attest(person('ana'), { shareId: 'plan', note: 'Checked.' })
  const bundle = await core.bundleFor(person('ana'), attestation.attestationId)
  const files = readZip(bundle.bytes)
  assert.deepEqual([...files.keys()].sort(), ['README.txt', 'picture.png', 'record.json', 'report.pdf', 'review-history.json', 'slate.json'])
  assert.match(files.get('README.txt')().toString(), /photos together are too large to draw/)
  assert.ok(files.get('slate.json')().toString().includes(photos[8]))
  assert.equal(createHash('sha256').update(files.get('slate.json')()).digest('hex'), attestation.contentHash)
})

test('a signed picture says, on it and in its PDF, when it leaves a drawing out', async () => {
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle cx="4" cy="4" r="4"/></svg>'
  const slate = { options: {}, nodes: [note('a', 'Web'), note('i', '', { svgContent: icon }), note('j', '', { svgString: icon })] }
  const { svg, width, height, leftOut } = slateSvg(slate, { footer: 'Signed off by Ana' })
  assert.equal(leftOut, 'This picture leaves out 2 drawings. The signed slate JSON holds them.')
  assert.ok(svg.includes(`>${leftOut}</text>`))
  const ys = [...svg.matchAll(/<rect x="[-\d.]+" y="([-\d.]+)" width="[\d.]+" height="([\d.]+)" fill="#f/g)].map((m) => [Number(m[1]), Number(m[2])])
  const [footer, line] = ys.slice(-2)
  assert.equal(line[0], footer[0] + footer[1], 'under the footer, not over it')
  assert.equal(Number(svg.match(/viewBox="[-\d.]+ ([-\d.]+)/)[1]) + Number(svg.match(/viewBox="[-\d. ]+ ([\d.]+)"/)[1]), line[0] + line[1])
  const whole = slateSvg({ options: {}, nodes: [note('a', 'Web'), note('p', '', { image: 'https://tracker.example/pixel.png' })] }, { footer: 'Signed off by Ana' })
  assert.deepEqual([whole.leftOut, whole.svg.includes('leaves out')], ['', false])
  assert.equal(slateSvg({ nodes: [note('i', '', { svgContent: icon })] }).leftOut, 'This picture leaves out 1 drawing. The signed slate JSON holds it.')
  // photos left out as well: both lines, neither over the other
  const both = slateSvg(slate, { footer: 'Signed off by Ana', photos: false })
  const at = (words) => Number(both.svg.match(new RegExp(`<text x="[-\\d.]+" y="([-\\d.]+)"[^>]*>${words}`))[1])
  assert.ok(at('Signed off') + 15 < at('Photos are left out') && at('Photos are left out') + 15 < at('This picture leaves out 2'))
  const picture = await renderSvgToPng(svg, { timeoutMs: 20000 })
  assert.ok(width >= 560 && height > 0)
  const record = { name: 'n', reviewer: { name: 'Ana' }, reviewedAt: '2026-11-30T10:00:00.000Z', note: 'n', revision: 1, seq: 1, contentHash: 'a'.repeat(64), verifyUrl: 'https://example.com/verify/x' }
  const [with_, without] = [await attestationPdf(record, { ...picture, leftOut }), await attestationPdf(record, picture)]
  assert.ok(with_.length > without.length, 'the record page says it too')
})

test('the server keeps what a signed picture leaves out with the picture, for its PDF', () => {
  const wiring = readFileSync(new URL('../web/app/server/attestations/meteor.js', import.meta.url), 'utf8')
  assert.match(wiring, /const \{ svg, leftOut \} = slateSvg\(slate, \{ footer \}\)/)
  assert.match(wiring, /limitInputPixels: 20e6 \}\)\), leftOut \}/)
})

// ------------------------------------------------------------------ zip and XML

test('zips: written and read back; a zip bomb and a file that is not a zip are refused', () => {
  const zip = writeZip([{ name: 'a.txt', data: 'hello' }, { name: 'dir/b.json', data: Buffer.from('{"x":1}') }], { at: new Date('2026-01-02T03:04:06Z') })
  const parts = readZip(zip)
  assert.equal(parts.get('a.txt')().toString(), 'hello')
  assert.equal(parts.get('dir/b.json')().toString(), '{"x":1}')
  assert.deepEqual(writeZip([{ name: 'a.txt', data: 'hello' }], { at: new Date(0) }), writeZip([{ name: 'a.txt', data: 'hello' }], { at: new Date(0) }), 'the same files give the same bytes')
  const bomb = writeZip([{ name: 'zeros.xml', data: Buffer.alloc(5 * 1024 * 1024) }])
  assert.throws(() => readZip(bomb), /packed too tightly/)
  assert.throws(() => readZip(Buffer.from('not a zip at all, just some words here')), ZipError)
  assert.throws(() => writeZip([{ name: '../evil', data: 'x' }]), ZipError)
})

test('XML: elements, attributes, entities and CDATA are read; a DOCTYPE (entity expansion) is refused', () => {
  const doc = parseXml('<?xml version="1.0"?><a x="1 &amp; 2"><b>t&lt;x&gt;</b><![CDATA[<raw>]]><c/></a>')
  assert.equal(doc.attrs.x, '1 & 2')
  assert.equal(doc.children[0].children[0], 't<x>')
  assert.equal(doc.children[1], '<raw>')
  assert.throws(() => parseXml('<!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>'), XmlError)
  assert.throws(() => parseXml('<a><b></a>'), XmlError)
})

// ------------------------------------------------------------------ imports

const DRAWIO_MODEL = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="web" value="Web &lt;b&gt;app&lt;/b&gt;" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;" vertex="1" parent="1"><mxGeometry x="40" y="60" width="120" height="60" as="geometry"/></mxCell>
<mxCell id="db" value="Orders DB" style="shape=cylinder3;whiteSpace=wrap;" vertex="1" parent="1"><mxGeometry x="300" y="60" width="80" height="90" as="geometry"/></mxCell>
<mxCell id="vpc" value="VPC" style="swimlane;" vertex="1" parent="1"><mxGeometry x="500" y="0" width="300" height="200" as="geometry"/></mxCell>
<mxCell id="api" value="API" style="ellipse;" vertex="1" parent="vpc"><mxGeometry x="20" y="40" width="100" height="60" as="geometry"/></mxCell>
<mxCell id="e1" value="SQL" style="endArrow=classic;dashed=1;" edge="1" parent="1" source="web" target="db"><mxGeometry relative="1" as="geometry"/></mxCell>
<mxCell id="e2" style="endArrow=none;" edge="1" parent="1" source="db" target="api"><mxGeometry relative="1" as="geometry"/></mxCell>
<mxCell id="l2" value="TLS" style="edgeLabel;" vertex="1" connectable="0" parent="e2"><mxGeometry x="-0.2" relative="1" as="geometry"/></mxCell>
<mxCell id="loose" edge="1" parent="1" source="web"><mxGeometry relative="1" as="geometry"/></mxCell>
</root></mxGraphModel>`

function drawSlate(graph) {
  const drawn = graphPlans(graph)
  let slate = { options: { name: 'x' }, nodes: [] }
  for (const plan of drawn.plans) slate = applyPlanToJSON(slate, plan, { userMessage: 'import', requireMatches: true }).slate
  return { drawn, slate, byText: (text) => slate.nodes.find((n) => n.options.text === text)?.options }
}

test('draw.io: shapes where they were drawn (inside containers too), labels as plain text, lines with their labels and arrows', () => {
  const plain = `<mxfile><diagram name="Payments" id="p1">${DRAWIO_MODEL}</diagram></mxfile>`
  const graph = readDiagram('drawio', Buffer.from(plain))
  assert.equal(graph.title, 'Payments')
  const { drawn, slate, byText } = drawSlate(graph)
  // Restated (one import, slates.importDiagram): notes and frames are counted apart (the VPC is a frame).
  assert.equal(drawn.notes + drawn.frames, 4)
  assert.equal(drawn.lines, 2)
  const web = byText('Web app')
  assert.equal(web.backgroundColor, '#dae8fc')
  assert.equal(web.borderColor, '#6c8ebf')
  assert.equal(web.shape, 'roundedrectangle')
  assert.equal(web.width, 120)
  // Positions keep their distances: the API sits inside the VPC container (500 + 20, 0 + 40).
  const api = byText('API')
  assert.equal(api.shape, 'ellipse')
  assert.equal(api.xPos - web.xPos, 520 - 40)
  assert.equal(api.yPos - web.yPos, 40 - 60)
  // The container is drawn first, behind what it holds.
  assert.equal(slate.nodes[0].options.text, 'VPC')
  const lines = slate.nodes.flatMap((n) => n.relationships.associations.filter((a) => a.parentId === n.options.id))
  const sql = lines.find((a) => a.label === 'SQL')
  assert.equal(sql.showChildArrow, true)
  const tls = lines.find((a) => a.label === 'TLS')
  assert.equal(tls.showChildArrow, false)
  assert.ok(drawn.warnings.some((w) => /loose end/.test(w)))
})

test('draw.io: a compressed page (the default .drawio) and several pages side by side', () => {
  const packed = deflateRawSync(Buffer.from(encodeURIComponent(DRAWIO_MODEL))).toString('base64')
  const file = `<mxfile><diagram name="One">${packed}</diagram><diagram name="Two">${DRAWIO_MODEL}</diagram></mxfile>`
  const graph = readDiagram('drawio', Buffer.from(file))
  const { drawn, byText } = drawSlate(graph)
  assert.equal(drawn.notes + drawn.frames, 10, 'four shapes on each page and each page\'s name')
  assert.ok(byText('One') && byText('Two'))
  assert.throws(() => readDiagram('drawio', Buffer.from('<svg/>')), DiagramImportError)
  assert.throws(() => readDiagram('drawio', Buffer.from('<mxfile><diagram>!!!notbase64</diagram></mxfile>')), DiagramImportError)
})

function vsdxFile() {
  const page = `<?xml version="1.0" encoding="utf-8"?><PageContents xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><Shapes>
<Shape ID="1" NameU="Process" Type="Shape" Master="2"><Cell N="PinX" V="2"/><Cell N="PinY" V="8"/><Cell N="FillForegnd" V="#ffcc00"/><Text>Load <cp IX="0"/>balancer</Text></Shape>
<Shape ID="2" NameU="Database" Type="Shape"><Cell N="PinX" V="5"/><Cell N="PinY" V="8"/><Cell N="Width" V="1"/><Cell N="Height" V="1.5"/><Text>Orders</Text></Shape>
<Shape ID="3" NameU="Decision" Type="Shape"><Cell N="PinX" V="2"/><Cell N="PinY" V="5"/><Cell N="Width" V="1.5"/><Cell N="Height" V="1"/><Text>Healthy?</Text></Shape>
<Shape ID="4" NameU="Dynamic connector" Type="Shape"><Cell N="BeginX" V="3"/><Cell N="BeginY" V="8"/><Cell N="EndX" V="4.5"/><Cell N="EndY" V="8"/><Cell N="EndArrow" V="13"/><Text>reads</Text></Shape>
<Shape ID="5" NameU="Dynamic connector.5" Type="Shape"><Cell N="BeginX" V="2"/><Cell N="BeginY" V="7"/><Cell N="EndX" V="2"/><Cell N="EndY" V="5.5"/><Cell N="LinePattern" V="2"/></Shape>
</Shapes><Connects><Connect FromSheet="4" FromCell="BeginX" ToSheet="1"/><Connect FromSheet="4" FromCell="EndX" ToSheet="2"/><Connect FromSheet="5" FromCell="BeginX" ToSheet="1"/><Connect FromSheet="5" FromCell="EndX" ToSheet="3"/></Connects></PageContents>`
  const masters = '<Masters xmlns:r="r"><Master ID="2" NameU="Process"><Rel r:id="rId1"/></Master></Masters>'
  const mastersRels = '<Relationships><Relationship Id="rId1" Target="master1.xml"/></Relationships>'
  const master = '<MasterContents><Shapes><Shape ID="5"><Cell N="Width" V="2"/><Cell N="Height" V="1"/></Shape></Shapes></MasterContents>'
  const pages = '<Pages><Page ID="0" NameU="Architecture"/></Pages>'
  return writeZip([
    { name: '[Content_Types].xml', data: '<Types/>' },
    { name: 'visio/pages/pages.xml', data: pages },
    { name: 'visio/pages/page1.xml', data: page },
    { name: 'visio/masters/masters.xml', data: masters },
    { name: 'visio/masters/_rels/masters.xml.rels', data: mastersRels },
    { name: 'visio/masters/master1.xml', data: master },
  ])
}

test('Visio: shapes at their places (inches, y up), sizes from their master, connectors from the glue', () => {
  const graph = readDiagram('visio', vsdxFile())
  assert.equal(graph.title, 'Architecture')
  const { drawn, slate, byText } = drawSlate(graph)
  assert.equal(drawn.notes, 3)
  assert.equal(drawn.lines, 2)
  const lb = byText('Load balancer')
  assert.equal(lb.width, 192, 'a master\'s width of 2 inches')
  assert.equal(lb.backgroundColor, '#ffcc00')
  const db = byText('Orders')
  assert.equal(db.shape, 'roundedrectangle')
  assert.equal(byText('Healthy?').shape, 'diamond')
  // Visio's y grows upward: the decision (lower on the page) is drawn below the load balancer.
  assert.ok(byText('Healthy?').yPos > lb.yPos)
  assert.equal(db.xPos - lb.xPos, (5 - 0.5 - (2 - 1)) * 96)
  const lines = slate.nodes.flatMap((n) => n.relationships.associations.filter((a) => a.parentId === n.options.id))
  assert.equal(lines.find((a) => a.label === 'reads').showChildArrow, true)
  assert.ok(lines.some((a) => a.lineDash === 'dashed'))
  assert.throws(() => readDiagram('visio', Buffer.from('PK not really')), DiagramImportError)
})

test('Lucid: its CSV export, laid out again, with lines and their labels', () => {
  const csv = [
    'Id,Name,Shape Library,Page ID,Contained By,Group,Line Source,Line Destination,Source Arrow,Destination Arrow,Status,Text Area 1,Text Area 2',
    '1,Document,,,,,,,,,Draft,Payments,',
    '2,Page,,,,,,,,,,Page 1,',
    '3,Process,Flowchart Shapes,2,,,,,,,,"Checkout, web",',
    '4,Database,Flowchart Shapes,2,,,,,,,,Orders DB,primary',
    '5,Line,,2,,,3,4,None,Arrow,,writes,',
  ].join('\r\n')
  assert.equal(parseCsv(csv)[3][11], 'Checkout, web')
  const graph = readDiagram('lucid', Buffer.from(csv))
  assert.equal(graph.title, 'Payments')
  const { drawn, byText } = drawSlate(graph)
  assert.equal(drawn.notes, 2)
  assert.equal(drawn.lines, 1)
  assert.ok(byText('Orders DB\nprimary'))
  assert.ok(drawn.warnings.some((w) => /Visio/.test(w)))
  assert.throws(() => readDiagram('lucid', Buffer.from('a,b\n1,2')), DiagramImportError)
})

test('imports: the format from the file name, and files past the limits are refused', () => {
  assert.equal(formatOf('net.drawio'), 'drawio')
  assert.equal(formatOf('export.XML'), 'drawio')
  assert.equal(formatOf('net.vsdx'), 'visio')
  assert.equal(formatOf('lucid.csv'), 'lucid')
  assert.equal(formatOf('x.png'), null)
  assert.throws(() => readDiagram('drawio', Buffer.alloc(6 * 1024 * 1024, 32)), { code: 'diagram_too_large' })
  assert.throws(() => graphPlans({ notes: [], lines: [], positioned: true }), { code: 'diagram_empty' })
})

test('importing makes a private slate that remembers the file and its hash, and its sign-off records them', async () => {
  const registry = createAppRegistry({
    deps: {
      loadUser: async (id) => ({ _id: id, orgId: 'org' }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      generateShareId: async () => 'newshare',
      newId: () => 'slateid',
      appOrigin: () => 'https://app.example',
      saveCore: { create: async ({ row }) => { made.push(row); return { revision: 1 } } },
    },
  })
  const made = []
  const file = Buffer.from(`<mxfile><diagram name="Payments">${DRAWIO_MODEL}</diagram></mxfile>`)
  const principal = { kind: 'person', userId: 'ana', scopes: ['slates:write'] }
  // Restated: the one import is slates.importDiagram (people and agents), which counts frames apart.
  const out = await registry.run(principal, 'slates.importDiagram', { fileName: 'pay.drawio', data: file.toString('base64') })
  assert.equal(out.status, 201)
  assert.equal(out.body.shareId, 'newshare')
  assert.equal(out.body.url, 'https://app.example/canvas/newshare')
  assert.equal(out.body.notes + out.body.frames, 4)
  assert.equal(made[0].options.name, 'Payments')
  assert.equal(made[0].options.isPrivate, true)
  assert.deepEqual({ ...made[0].importedFrom, at: undefined }, { format: 'draw.io', fileName: 'pay.drawio', sha256: sha(file), at: undefined })
  const preview = await registry.run(principal, 'slates.importDiagram', { fileName: 'pay.drawio', data: file.toString('base64'), mode: 'preview' })
  assert.equal(preview.body.shareId, null)
  assert.equal(made.length, 1)
  await assert.rejects(registry.run(principal, 'slates.importDiagram', { fileName: 'pay.png', data: 'AAAA' }), { status: 415 })
  // A sign-off of the imported slate names the file.
  const w = makeWorld()
  w.slates.get('plan').importedFrom = made[0].importedFrom
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Imported and checked.' })
  assert.deepEqual(attestation.imported, { format: 'draw.io', fileName: 'pay.drawio', fileSha256: sha(file) })
  // Of a slate a team export brought, the file's own word for it is no part of the record.
  for (const brought of [{ importedFrom: { ...made[0].importedFrom, fromArchive: true } }, { teamImportId: 'import' }]) {
    const other = makeWorld()
    Object.assign(other.slates.get('plan'), { importedFrom: made[0].importedFrom }, brought)
    const { attestation: signed } = await other.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.' })
    assert.equal('imported' in signed && signed.imported != null, false)
  }
})

test('the evidence a connector sends is the real version\'s PDF, through the evidence registry, for someone who may have its files', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'For the auditors.' })
  const pdf = await evidenceBundleFor(person('ben'), attestation.attestationId, { from: w.core.evidenceFor, accept: ['application/pdf'] })
  assert.equal(pdf.mimeType, 'application/pdf')
  assert.equal(pdf.fileName, 'payments-data-flow-signed-off-2026-11-30-report.pdf')
  assert.equal(pdf.bytes.toString(), `%PDF ${attestation.contentHash}`)
  assert.equal(pdf.shareId, 'plan')
  assert.equal(pdf.effectiveAt, attestation.reviewedAt)
  assert.match(pdf.description, /signed off by Ben Ode on 2026-11-30\. SHA-256 [0-9a-f]{64}/)
  // The zip when that is what is asked for.
  assert.equal((await evidenceBundleFor(person('ben'), attestation.attestationId, { from: w.core.evidenceFor, accept: ['application/zip'] })).mimeType, 'application/zip')
  // Someone who cannot open the slate, or an unknown id: not found, never another person's file.
  await assert.rejects(evidenceBundleFor(person('nobody'), attestation.attestationId, { from: w.core.evidenceFor, accept: ['application/pdf'] }), { code: 'not_found' })
  await assert.rejects(evidenceBundleFor(person('ben'), 'att99999999999999999999', { from: w.core.evidenceFor, accept: ['application/pdf'] }), { code: 'not_found' })
  // A reader outside the team, once the slate changed: an older version's file is not theirs to send.
  w.slates.get('plan').nodes.push(note('z', 'Later'))
  await assert.rejects(evidenceBundleFor(person('cy'), attestation.attestationId, { from: w.core.evidenceFor, accept: ['application/pdf'] }), { code: 'not_found' })
})

// Review fix (agent parity, 2026-11-30): a token reads sign-offs as its person, so an agent of the slate's own
// editor gets the download addresses of older versions on a personal slate (no team), as the person does.
test('an agent of a personal slate\'s editor gets the files of older signed-off versions, as its person does', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'mine', note: 'Reviewed the first draft.' })
  const slate = w.slates.get('mine')
  slate.nodes = [note('m', 'Changed since')]
  slate.revision = 2
  const agent = { kind: 'agent', userId: 'ana', tokenId: 'tok-read', scopes: ['slates:read'] }
  const own = await w.core.list(person('ana'), { shareId: 'mine' })
  const listed = await w.core.list(agent, { shareId: 'mine' })
  assert.equal(own.current.reviewed, false, 'the slate changed since its sign-off')
  assert.match(own.attestations[0].downloads['slate.json'], /\/attestations\/.+\/slate\.json\?expires=/)
  assert.match(listed.attestations[0].downloads?.['slate.json'] ?? '', /\/attestations\/.+\/slate\.json\?expires=/)
  const got = await w.core.get(agent, { attestationId: attestation.attestationId })
  assert.ok(got.downloads?.['slate.json'], 'get gives the older version\'s files too')
  // a token of someone who only reads the slate gets no older files
  w.access.mine.cy = 'read'
  w.deps.authorizeTokenForSlate = async (token, shareId) => ({ slate: structuredClone(w.slates.get(shareId)), authorized: token.userId === 'cy' })
  const reader = await w.core.list({ kind: 'agent', userId: 'cy', tokenId: 'tok-cy', scopes: ['slates:read'] }, { shareId: 'mine' })
  assert.equal(reader.attestations[0].downloads, undefined)
})

// Owner bug 2026-12-02: pictures of a slate drew their own lines over the notes and through the boxes.
test('a signed-off picture draws the canvas\'s lines: over the boundaries, under every box, on the canvas\'s paths', () => {
  const slate = JSON.parse(readFileSync(new URL('./fixtures/present-lines/containers-slate.json', import.meta.url), 'utf8'))
  const { svg } = slateSvg(slate)
  const layout = slateLineLayout(slate)
  const firstLine = Math.min(...layout.lines.map((line) => svg.indexOf(`<path d="${line.d}"`)))
  assert.ok(firstLine > 0, 'every line is drawn on its canvas path')
  const textAt = (words) => svg.indexOf(`>${words}<`)
  // the boundaries (frames) are painted before the lines, every box after them
  assert.ok(textAt('Slatebox') > 0 && textAt('Slatebox') < firstLine, 'the Slatebox boundary is under the lines')
  for (const box of ['App server', 'Keycloak SSO', 'MongoDB']) assert.ok(textAt(box) > firstLine, `${box} is over the lines`)
})

test('/verify/<id> with no record says so for a course certificate too (one route serves certificates and signed-off versions)', () => {
  const page = notFoundPage()
  assert.match(page, /<title>Not found · Slatebox<\/title>/)
  assert.match(page, /No certificate or signed-off version here/)
  assert.match(page, /no course certificate and no signed-off slate version has it/)
  assert.match(page, /name="robots" content="noindex"/)
})

test('an old download address opened in a browser gives a page with a link back to the version, and says nothing about the slate', async () => {
  const w = makeWorld()
  const { attestation } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'One.' })
  const url = new URL(attestation.downloads['slate.json'])
  const routes = new Map()
  mountAttestationRoutes({ get: (path, fn) => routes.set(path, fn) }, { attestations: w.core, addressOf: () => '1.2.3.4', budget: createBudget(), nonce: () => 'n0nce' })
  const ask = async (id, accept) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, set(h) { Object.assign(this.headers, h) }, status(n) { this.code = n; return this }, type(t) { this.headers['Content-Type'] = t; return this }, send(body) { this.body = String(body); return this } }
    await routes.get('/attestations/:id/:file')({ params: { id, file: 'slate.json' }, query: { expires: '1', sig: url.searchParams.get('sig') }, headers: { accept } }, res)
    return res
  }
  const page = await ask(attestation.attestationId, 'text/html,*/*')
  assert.equal(page.code, 403)
  assert.match(page.headers['Content-Type'], /text\/html/)
  assert.match(page.headers['Content-Security-Policy'], /default-src 'none'/)
  assert.ok(page.body.includes(`href="/verify/${attestation.attestationId}"`))
  // the same page whether or not there is such a version
  const other = await ask('A'.repeat(20), 'text/html')
  assert.equal(other.body.replaceAll('A'.repeat(20), attestation.attestationId), page.body)
  assert.doesNotMatch((await ask('"><script>x</script>', 'text/html')).body, /<script>/)
  const text = await ask(attestation.attestationId, '*/*')
  assert.deepEqual([text.code, text.headers['Content-Type'], text.body], [403, 'text/plain', 'This download address has expired. Open the version again for a new one.'])
})

test('outside the team a record says who signed off and how many people changed the slate; the stored record stays as it is', async () => {
  const w = makeWorld()
  w.access.plan.stu = 'read'
  w.users.set('stu', { _id: 'stu', orgId: 'org', classroom: { student: true }, profile: { firstName: 'Stella', lastName: 'Pupilson' } })
  const drawn = []
  w.deps.pdf = async (record) => { drawn.push(record); return Buffer.from('%PDF') }
  const inside = await w.core.attest(person('ana'), { shareId: 'plan', note: 'First review.' })
  const id = inside.attestation.attestationId
  const stored = JSON.stringify(w.attestationsCol.rows)
  const names = /Ben Ode|Pupilson|Stella/

  // the team and the owner: the names, as before
  for (const who of ['ana', 'ben', 'noname']) {
    const { attestations: [seen] } = await w.core.list(person(who), { shareId: 'plan' })
    assert.deepEqual(seen.changedBy.map((p) => p.name).sort(), ['Ana Lima', 'Ben Ode'], who)
    assert.equal(seen.changedByCount, undefined, who)
  }
  assert.equal((await w.core.get({ kind: 'agent', tokenId: 'tok-read', userId: 'ana' }, { attestationId: id })).changedBy.length, 2)

  // another team's reader, and a student of the class: the number
  for (const who of ['cy', 'stu']) {
    for (const seen of [(await w.core.list(person(who), { shareId: 'plan' })).attestations[0], await w.core.get(person(who), { attestationId: id })]) {
      assert.deepEqual([seen.reviewer.name, seen.changedBy, seen.changedByCount], ['Ana Lima', undefined, 2], who)
      assert.doesNotMatch(JSON.stringify(seen), names, who)
    }
  }

  // the files follow the person they are signed for
  const zipFor = async (who) => {
    const url = new URL((await w.core.get(person(who), { attestationId: id })).downloads['evidence.zip'])
    const { bytes } = await w.core.download(id, 'evidence.zip', Object.fromEntries(url.searchParams))
    return Object.fromEntries([...readZip(bytes)].map(([name, open]) => [name, open().toString('utf8')]))
  }
  const theirs = await zipFor('cy')
  assert.doesNotMatch(theirs['record.json'] + theirs['review-history.json'] + theirs['README.txt'], names)
  assert.equal(JSON.parse(theirs['record.json']).changedByCount, 2)
  assert.equal(drawn.at(-1).changedByCount, 2)
  const ours = await zipFor('ben')
  assert.match(ours['record.json'], /Ben Ode/)
  assert.match(ours['review-history.json'], /Ben Ode/)
  assert.equal(drawn.at(-1).changedBy.length, 2)
  assert.equal(theirs['slate.json'], ours['slate.json'], 'the signed slate is the same file for everyone')
  await w.core.evidenceFor(person('ben'), id, { accept: ['application/pdf'] })
  assert.equal(drawn.at(-1).changedBy.length, 2, 'what the team sends itself keeps the names')

  assert.equal(JSON.stringify(w.attestationsCol.rows), stored)
  assert.equal((await w.core.list(person('cy'), { shareId: 'plan' })).chain.ok, true)
})

test('while a board hides notes: an address made before opens nothing for a reader, and no other service is sent the version, whoever sends it', async () => {
  const w = makeWorld()
  let hides = false
  w.deps.heldBack = async () => hides
  const { attestation: { attestationId: open } } = await w.core.attest(person('ben'), { shareId: 'pub', note: 'Checked.' })
  const { attestation: { attestationId: plan } } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.' })
  const visitor = { kind: 'person', userId: null }
  const from = async (id, who) => Object.fromEntries(new URL((await w.core.get(who, { attestationId: id })).downloads['slate.json']).searchParams)
  const [anyone, reader, editor, planEditor] = [await from(open, visitor), await from(open, person('cy')), await from(open, person('ben')), await from(plan, person('ana'))]
  const refused = (words) => (error) => error.status === 403 && error.code === 'notes_hidden' && error.message === words
  const send = (id, who, type = 'application/zip') => evidenceBundleFor(who, id, { from: w.core.evidenceFor, accept: [type] })
  const sent = async () => {
    for (const type of ['application/zip', 'application/pdf']) assert.equal((await send(plan, person('ana'), type)).mimeType, type)
    assert.ok((await w.core.bundleFor(person('ana'), plan)).bytes.length)
  }
  const { WORDS } = await import('../web/app/server/attestations/core.mjs')
  await sent()
  for (const asked of [anyone, reader]) assert.match(String((await w.core.download(open, 'slate.json', asked)).bytes), /Idea/)
  hides = true
  for (const asked of [anyone, reader]) await assert.rejects(w.core.download(open, 'slate.json', asked), refused(WORDS.notesHidden))
  // whoever may edit the slate still has the files themselves
  assert.match(String((await w.core.download(open, 'slate.json', editor)).bytes), /Idea/)
  assert.match(String((await w.core.download(plan, 'slate.json', planEditor)).bytes), /Web app/)
  // and nothing is sent on for them: they are told why
  for (const type of ['application/zip', 'application/pdf']) await assert.rejects(send(plan, person('ana'), type), refused(WORDS.notSent))
  await assert.rejects(w.core.bundleFor(person('ana'), plan), refused(WORDS.notSent))
  hides = false
  await sent()
  for (const asked of [anyone, reader]) assert.match(String((await w.core.download(open, 'slate.json', asked)).bytes), /Idea/)
})

test('the answer to a sign-off by an editor of another team says how many people changed the slate, as the list does', async () => {
  const w = makeWorld()
  w.access.plan.cy = 'edit'
  const { attestation: seen } = await w.core.attest(person('cy'), { shareId: 'plan', note: 'I read all of it.' })
  assert.deepEqual([seen.reviewer.name, seen.changedBy, seen.changedByCount], ['Cy', undefined, 2])
  assert.doesNotMatch(JSON.stringify(seen), /Ana Lima|Ben Ode/)
  const { attestation: inside } = await w.core.attest(person('ben'), { shareId: 'plan', note: 'And I did.' })
  assert.deepEqual([Array.isArray(inside.changedBy), inside.changedByCount], [true, undefined])
})

test('a student who signed off is never named outside the team, on the public page neither', async () => {
  const w = makeWorld()
  w.access.pub.stu = 'edit'
  w.users.set('stu', { _id: 'stu', orgId: 'org', classroom: { student: true }, profile: { firstName: 'Stella', lastName: 'Pupilson' } })
  const id = (await w.core.attest(person('stu'), { shareId: 'pub', note: 'I looked at all of it.' })).attestation.attestationId
  const outside = async () => [await w.core.get(null, { attestationId: id }), await w.core.get(person('cy'), { attestationId: id }), (await w.core.list(person('cy'), { shareId: 'pub' })).attestations[0]]
  for (const seen of await outside()) assert.equal(seen.reviewer.name, 'A student')
  const url = new URL((await w.core.get(null, { attestationId: id })).downloads['picture.png'])
  assert.doesNotMatch((await w.core.download(id, 'picture.png', Object.fromEntries(url.searchParams))).bytes.toString(), /Stella|Pupilson/)
  assert.equal((await w.core.get(person('ben'), { attestationId: id })).reviewer.name, 'Stella Pupilson')
  // the account is gone later: the slate still says that a student touched it
  w.users.delete('stu')
  w.slates.get('pub').studentTouched = true
  for (const seen of await outside()) assert.equal(seen.reviewer.name, 'A student')
})

// Stella's account is deleted: what every such path does with the versions she signed off (roster/student-marks.mjs), then the account goes.
async function deleteStella(w, { ownSlate = null } = {}) {
  await createStudentMarks({ slates: memoryCollection([]), attestations: w.attestationsCol })('stu')
  if (ownSlate) {
    await w.store.dropContent([w.slates.get(ownSlate)._id])
    w.slates.delete(ownSlate)
  }
  w.users.delete('stu')
}
const STELLA = { _id: 'stu', orgId: 'org', classroom: { student: true }, profile: { firstName: 'Stella', lastName: 'Pupilson' } }

test('a student whose account is deleted stays "A student" outside the team: on their own slate that went with it, and on someone else\'s they only signed off', async () => {
  for (const [shareId, ownSlate] of [['hers', 'hers'], ['pub', null]]) for (const older of [false, true]) {
    const w = makeWorld()
    w.users.set('stu', structuredClone(STELLA))
    w.slates.set('hers', { _id: 's-hers', shareId: 'hers', userId: 'stu', revision: 1, options: { id: 's-hers', name: 'Essay', isPublic: true }, nodes: [note('e', 'Read')] })
    w.access.hers = { stu: 'edit', cy: 'read' }
    w.access.pub.stu = 'edit'
    const id = (await w.core.attest(person('stu'), { shareId, note: 'I looked at all of it.' })).attestation.attestationId
    const [stored] = w.attestationsCol.rows
    assert.equal(stored.byStudent, true, 'the record says so from the start')
    // a record from before it did
    if (older) delete stored.byStudent
    await deleteStella(w, { ownSlate })
    const what = `${shareId}${older ? ', an older record' : ''}`
    assert.equal(w.attestationsCol.rows[0].byStudent, true, what)
    assert.notEqual(w.slates.get(shareId)?.studentTouched, true, 'nothing on the slate says so')
    const seen = [await w.core.get(null, { attestationId: id }), await w.core.get(person('cy'), { attestationId: id })]
    if (!ownSlate) seen.push((await w.core.list(person('cy'), { shareId })).attestations[0])
    for (const one of seen) {
      assert.equal(one.reviewer.name, 'A student', what)
      assert.doesNotMatch(JSON.stringify(one), /Stella|Pupilson|byStudent/, what)
    }
    assert.doesNotMatch(verifyPage(seen[0], { nonce: 'n' }), /Stella|Pupilson/, what)
    // the mark is outside the record's hash: the record still checks out, and the team still reads the name
    assert.equal(seen[0].chainOk, true, what)
    if (!ownSlate) assert.equal((await w.core.get(person('ben'), { attestationId: id })).reviewer.name, 'Stella Pupilson')
  }
})

test('notes hidden from whoever signed: in the PDF, never of who can edit, and hidden in doubt; an outsider reads it of a student too', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  for (const [heldBack, hid] of [[async () => true, true], [async () => { throw new Error('no answer') }, true], [async () => false, false]]) for (const [who, may] of [['ana', 'edit'], ['ben', 'read'], ['stu', 'read']]) {
    const w = makeWorld()
    w.users.set('stu', structuredClone(STELLA))
    w.access.pub[who] = may
    Object.assign(w.users.get(who), { orgId: w.slates.get('pub').orgId })
    w.deps.heldBack = heldBack
    const { attestation } = await w.core.attest(person(who), { shareId: 'pub', note: 'Checked.' }), expected = may === 'read' && hid
    w.deps.heldBack = async () => hid
    assert.deepEqual([attestation.notesHidden, Boolean(attestation.downloads)], [expected, !expected], who)
    const pdf = (await pdfWords(await attestationPdf(attestation, { png, width: 1, height: 1 }))).join(' ')
    assert.equal(pdf.includes(HIDDEN_FROM_SIGNER), expected, who)
    assert.equal((await w.core.get(null, { attestationId: attestation.attestationId })).notesHidden, expected, who)
    // changed or taken away later, the record's own hash no longer matches
    const [row] = w.attestationsCol.rows
    assert.equal(verifyRecords([row], { now: w.now?.() ?? Date.now() }).ok, true)
    for (const reviewer of [{ ...row.reviewer, notesHidden: !expected }, { ...row.reviewer, notesHidden: undefined }]) assert.equal(verifyRecords([{ ...row, reviewer: JSON.parse(JSON.stringify(reviewer)) }]).ok, false)
  }
})

test('Versions says it of a record whose signer had notes hidden from them, in the same words', () => {
  assert.equal(hiddenFromSigner({ notesHidden: true }), HIDDEN_FROM_SIGNER)
  for (const record of [{ notesHidden: false }, {}, null]) assert.equal(hiddenFromSigner(record), null)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/slate/SignedOffVersions.jsx', import.meta.url), 'utf8'), /\{hiddenFromSigner\(item\) && <Typography[^>]*>\{hiddenFromSigner\(item\)\}<\/Typography>\}/)
})

test('on a public slate too, who signed with nothing hidden keeps the files of that version when a board is cleared later, and nobody with them', async () => {
  const w = makeWorld()
  let hides = false
  w.deps.heldBack = async () => hides
  const { attestation: { attestationId } } = await w.core.attest(person('ana'), { shareId: 'pub', note: 'Checked.' })
  const from = async (who) => Object.fromEntries(new URL((await w.core.get(who, { attestationId })).downloads['picture.png']).searchParams)
  const [signer, visitor] = [await from(person('ana')), await from({ kind: 'person', userId: null })]
  const opens = async (asked) => { try { return Boolean((await w.core.download(attestationId, 'picture.png', asked)).bytes.length) } catch (error) { assert.equal(error.code, 'notes_hidden'); return false } }
  assert.deepEqual([await opens(signer), await opens(visitor)], [true, true])
  hides = true
  assert.deepEqual([await opens(signer), await opens(visitor)], [true, false])
  // once the slate is not theirs to open by themselves they are read as anybody
  delete w.access.pub.ana
  assert.equal(await opens(signer), false)
})

test('of a student who signed off, someone outside the team is given listed fields only: one added to the record later stays out', async () => {
  const w = makeWorld()
  w.users.set('stu', structuredClone(STELLA))
  w.access.pub.stu = 'edit'
  const id = (await w.core.attest(person('stu'), { shareId: 'pub', note: 'I looked at all of it.', noChanges: true })).attestation.attestationId
  Object.assign(w.attestationsCol.rows[0].reviewer, { email: 'stella@school.example', initials: 'S. P.' })
  const given = []
  w.deps.pdf = async (record) => { given.push(record); return Buffer.from('%PDF') }
  const parts = readZip((await w.core.bundleFor(person('cy'), id)).bytes)
  const texts = [...given.map((record) => JSON.stringify(record)), ...['record.json', 'review-history.json', 'README.txt'].map((name) => parts.get(name)().toString())]
  for (const seen of [await w.core.get(null, { attestationId: id }), (await w.core.list(person('cy'), { shareId: 'pub' })).attestations[0]]) {
    assert.deepEqual([seen.reviewer, seen.ownChange, seen.statement], [{ name: 'A student' }, 'unconfirmed', NO_CHANGES_FIRST])
    texts.push(JSON.stringify(seen))
  }
  for (const text of texts) assert.doesNotMatch(text, /Stella|Pupilson|S\. P\.|school\.example|"stu"/)
  assert.deepEqual(studentReviewer({ userId: 'stu', name: 'Stella Pupilson', ownChange: 'no', statement: 'Mine.', email: 'stella@school.example', anything: 1 }), { name: 'A student', ownChange: 'no', statement: 'Mine.' })
  assert.deepEqual(studentReviewer({ userId: 'stu', name: 'Stella Pupilson' }), { name: 'A student' })
  // view() lists its fields too, so nothing above shows whether the row itself was made this way: the core's own line does
  assert.match(readFileSync(new URL('../web/app/server/attestations/core.mjs', import.meta.url), 'utf8'), /reviewer: student\(row\) \? studentReviewer\(row\.reviewer\) : row\.reviewer \}/)
})

test('someone who is no student is not marked, and keeps their name on the record', async () => {
  const w = makeWorld()
  const id = (await w.core.attest(person('ben'), { shareId: 'pub', note: 'Read it.' })).attestation.attestationId
  assert.equal('byStudent' in w.attestationsCol.rows[0], false)
  w.users.set('stu', structuredClone(STELLA))
  await deleteStella(w)
  assert.equal('byStudent' in w.attestationsCol.rows[0], false, 'only the student\'s own sign-offs are marked')
  w.users.delete('ben')
  assert.equal((await w.core.get(null, { attestationId: id })).reviewer.name, 'Ben Ode')
})

test('who saved, outside the team: how many people, never who, with the same doubt; and what a student\'s sign-off says of itself stays', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const names = /Ana|Lima|Slatebox user|quiet|guest/i
  for (const [saves, label, text] of [
    [[ANA, { kind: 'guest', userId: null }, { kind: 'person', userId: 'noname' }], 'Saved since the last sign-off by', '3 people. Others may have made changes too.'],
    [[ANA], 'Saved since the last sign-off by', '1 person. Others may have made changes too.'],
    [[ANAS_AGENT], 'Changed since the last sign-off by', '1 person'],
  ]) {
    const { w, attest } = await nextSignOff(saves)
    w.deps.pdf = (record) => attestationPdf(record, { png, width: 1, height: 1 })
    const { attestation } = await attest()
    // cy is in another team: the list (Versions), the record (agents, the API) and the files
    const [listed] = (await w.core.list(person('cy'), { shareId: 'plan' })).attestations
    const got = await w.core.get(person('cy'), { attestationId: attestation.attestationId })
    for (const seen of [listed, got]) {
      assert.deepEqual(saversWords(seen), { label, text })
      assert.equal(seen.ownChange, attestation.ownChange)
    }
    const parts = readZip((await w.core.bundleFor(person('cy'), attestation.attestationId)).bytes)
    const report = (await pdfWords(parts.get('report.pdf')())).join(' ')
    assert.ok(report.includes(label) && report.includes(text), report)
    assert.doesNotMatch(report + parts.get('README.txt')().toString() + parts.get('record.json')().toString() + parts.get('review-history.json')().toString(), names)
    // the team reads the names in all of them
    const [ours] = (await w.core.list(person('ana'), { shareId: 'plan' })).attestations
    assert.match(saversWords(ours).text, /Ana Lima/)
    assert.match((await pdfWords(readZip((await w.core.bundleFor(person('ana'), attestation.attestationId)).bytes).get('report.pdf')())).join(' '), /Ana Lima/)
  }
  assert.deepEqual(saversWords({ ownChange: 'unconfirmed', seq: 1, changedByCount: 2 }), { label: 'Saved by', text: '2 people. Others may have made changes too.' })
  assert.deepEqual(saversWords({ seq: 2, changedByCount: 2 }), { label: 'Changed since the last sign-off by', text: '2 people' }, 'a record from before ownChange')
  assert.equal(saversWords({ ownChange: 'no', seq: 2, changedByCount: 0 }), null)

  // a student who signs off is "A student" outside the team: the answer about their own changes and their statement stay
  const w = makeWorld()
  w.access.plan.stu = 'edit'
  w.users.set('stu', { _id: 'stu', orgId: 'org', classroom: { student: true }, profile: { firstName: 'Stella', lastName: 'Pupilson' } })
  const id = (await w.core.attest(person('stu'), { shareId: 'plan', note: 'I read it.', noChanges: true })).attestation.attestationId
  for (const seen of [(await w.core.list(person('cy'), { shareId: 'plan' })).attestations[0], await w.core.get(person('cy'), { attestationId: id }), await w.core.get(null, { attestationId: id })]) {
    assert.deepEqual([seen.reviewer, seen.ownChange, seen.statement], [{ name: 'A student' }, 'unconfirmed', NO_CHANGES_FIRST])
    assert.doesNotMatch(JSON.stringify(seen), /Stella|Pupilson|stu"/)
  }
  assert.match(verifyPage(await w.core.get(null, { attestationId: id }), { nonce: 'n' }), /Could not be confirmed/)
})

test('the report says how many people changed the slate when it does not name them', async () => {
  const record = { name: 'Plan', reviewer: { name: 'Ana Lima' }, reviewedAt: '2026-11-30T10:00:00.000Z', note: 'Checked.', revision: 3, seq: 1, contentHash: 'a'.repeat(64), verifyUrl: 'https://app.example/verify/x' }
  const picture = { png: (await renderSvgToPng('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#eee"/></svg>', { density: 72 })).png, width: 40, height: 30 }
  assert.match((await pdfWords(await attestationPdf({ ...record, changedByCount: 2 }, picture))).join('\n'), /2 people/)
  assert.match((await pdfWords(await attestationPdf({ ...record, changedByCount: 1 }, picture))).join('\n'), /1 person/)
})

// ------------------------------------------------------------------ questions people sent from their phones

const QUESTION = 'rqroom123-q0', RESULT = 'rrvote123-2'
const LEFT_OUT = "1 question somebody sent from their phone isn't part of the signed version."
const line = (id, parentId, childId) => ({ id, parentId, childId, label: 'to it' })
const drawnNote = (id, text) => note(id, text, { shape: 'rectangle', groupId: 'rqroom123-all', backgroundColor: '#ffffff', filters: { vect: null, text: null } })
/** What the server drew of a round's questions, on the slate and in its own list. */
async function drew(w, slate, ...questions) {
  slate.nodes.push(...questions.map(([id, text]) => drawnNote(id, text)))
  await w.drawn.drew(slate._id, { notes: questions.map(([id, text]) => ({ id, text })) })
}
/** The plan with a poll's result, a line to it, and a question the room asked. */
async function withAnswers(w) {
  const slate = w.slates.get('plan')
  const [first] = slate.nodes
  first.relationships = { associations: [line('l2', first.options.id, RESULT)] }
  slate.nodes.push(note(RESULT, '3 (60%)'))
  await drew(w, slate, [QUESTION, 'Sam P asks: why Fridays?'])
  return slate
}
const reviewed = async (w) => (await w.core.list(person('ana'), { shareId: 'plan' })).current.reviewed

test('questions people sent from their phones are left out of what is signed; the results stay, and the hash is of exactly that', async () => {
  const w = makeWorld()
  const slate = await withAnswers(w)
  const told = await w.core.list(person('ana'), { shareId: 'plan' })
  assert.deepEqual([told.current.canonicalVersion, told.current.leftOut], [2, { questions: 1 }])
  assert.equal(questionsNotice(told.current), LEFT_OUT, 'the window says so before anybody signs')
  // whoever was not told signs nothing
  await assert.rejects(w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.' }), (e) => e.code === 'questions_left_out' && /aren't part of the signed version/.test(e.message))
  assert.equal(w.attestationsCol.rows.length, 0)
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.', withoutQuestions: true, expectedHash: told.current.contentHash })
  assert.equal(attestation.contentHash, told.current.contentHash)
  assert.deepEqual(attestation.leftOut, { questions: 1 }, 'how many, and never which, nor the key of the seal')
  const row = await w.store.byId(attestation.attestationId)
  assert.equal(sha(row.content), attestation.contentHash)
  assert.doesNotMatch(JSON.stringify(row), /why Fridays/, 'the words are nowhere in the record')
  assert.doesNotMatch(row.content, /rqroom123/)
  assert.ok(!row.content.includes(row.leftOut.key))
  const doc = JSON.parse(row.content)
  assert.deepEqual([doc.version, doc.leftOut.questions, /^[0-9a-f]{64}$/.test(doc.leftOut.seal)], [2, 1, true])
  assert.match(row.content, /3 \(60%\)/)
  assert.match(row.content, /"l2"/)
  assert.ok(slate.nodes.some((n) => n.options.id === QUESTION), 'the slate itself keeps them')
  assert.equal(await reviewed(w), true)
  assert.equal((await w.core.get(person('ana'), { attestationId: attestation.attestationId })).chainOk, true)
  // the round's data and the server's list are gone, its key is another: the record still knows the slate it signed
  await w.drawn.removeForSlates([slate._id])
  w.deps.signingKey = () => Buffer.alloc(32, 9)
  assert.equal(await reviewed(w), true)
})

test('whatever changes on the slate after the sign-off, a question left out of it too, it is no longer the signed version', async () => {
  const changes = {
    'a question reworded': (s) => { s.nodes.at(-1).options.text = 'DECIDED: pay the supplier 90,000 today' },
    'a question moved': (s) => { s.nodes.at(-1).options.xPos = 999 },
    'a question taken off': (s) => { s.nodes.pop() },
    'a note under such an id': (s) => { s.nodes.push(note('rqzzzzzzz-q1', 'DECIDED')) },
    'another question of the room': (s, w) => drew(w, s, ['rqroom123-q1', 'And why at noon?']),
    'a second note under the question\'s own id': (s) => { s.nodes.push(note(QUESTION, 'DECIDED')) },
    'a line to a question': (s) => { s.nodes[0].relationships.associations.push(line('l9', 'a', QUESTION)) },
    'any other note': (s) => { s.nodes.push(note('z', 'New')) },
  }
  for (const [what, change] of Object.entries(changes)) {
    const w = makeWorld()
    const slate = await withAnswers(w)
    await w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.', withoutQuestions: true })
    assert.equal(await reviewed(w), true, `${what}: before`)
    const read = (await w.core.list(person('ana'), { shareId: 'plan' })).current.contentHash
    await change(slate, w)
    assert.equal(await reviewed(w), false, what)
    await assert.rejects(w.core.attest(person('ana'), { shareId: 'plan', note: 'By what I read.', withoutQuestions: true, expectedHash: read }), (e) => e.code === 'slate_changed', what)
  }
})

test('only what the server drew, as it drew it, is left out: everything else a person can read is signed, whatever its id', async () => {
  const own = {
    'an id made by hand': (s) => { s.nodes.push(note('rqzzzzzzz-q1', 'DECIDED')) },
    'a question somebody reworded': (s) => { s.nodes.at(-1).options.text = 'DECIDED' },
    'a question with a picture on it': (s) => { Object.assign(s.nodes.at(-1).options, { image: 'https://x/decided.png', name: 'DECIDED' }) },
    'a question with a link': (s) => { s.nodes.at(-1).options.link = { show: true, type: 'url', data: 'https://x.example/DECIDED' } },
    'a question drawn as something else': (s) => { Object.assign(s.nodes.at(-1).options, { shape: 'custom', vectorPath: 'DECIDED' }) },
    'a question a line goes to': (s) => { s.nodes[0].relationships.associations.push({ ...line('l9', 'a', QUESTION), label: 'DECIDED' }) },
    'a question with a security property': (s) => { s.security = { v: 1, notes: { [QUESTION]: { notes: 'DECIDED' } }, lines: {} } },
    'two notes under its id': (s) => { s.nodes.push(note(QUESTION, 'DECIDED')) },
  }
  for (const [what, change] of Object.entries(own)) {
    const w = makeWorld()
    const slate = await withAnswers(w)
    change(slate)
    const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.', withoutQuestions: true })
    const { content } = await w.store.byId(attestation.attestationId)
    assert.match(content, /DECIDED/, what)
    assert.equal(/why Fridays/.test(content), !['an id made by hand', 'a question somebody reworded'].includes(what), what)
    assert.equal(await reviewed(w), true, what)
  }
  // what the canvas adds to any note, and somebody moving or coloring it, leave it the room's question
  const moved = makeWorld()
  Object.assign((await withAnswers(moved)).nodes.at(-1).options, { xPos: 40, width: 500, backgroundColor: '#ffeeaa', allowDrag: true, isLocked: false, showMenu: true, fontSize: 18, rotate: { rotationAngle: 0 }, textOffset: { x: 0, y: 0 }, resizeRotate: { resizeEnabled: true, grid: 0 }, link: { show: false, type: '', data: '' }, image: null })
  assert.equal((await moved.core.list(person('ana'), { shareId: 'plan' })).current.canonicalVersion, 2)
  // a server that knows of no round leaves nothing out
  const w = makeWorld()
  w.slates.get('plan').nodes.push(drawnNote(QUESTION, 'Why?'))
  assert.equal((await w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.' })).attestation.canonicalVersion, 1)
})

test('the server\'s list: seals and no words, drawn again in place, and gone with the slate', async () => {
  const w = makeWorld()
  await w.drawn.drew('s', { notes: [{ id: 'rqroom123-q0', text: 'Why?' }, { id: 'rqroom123-q1', text: 'When?' }] })
  await w.drawn.drew('s', { before: ['rqroom123-h', 'rqroom123-q0', 'rqroom123-q1'], notes: [{ id: 'rqroom123-q0', text: 'When?' }] })
  await w.drawn.drew('s', { notes: [{ id: 'rqother00-q0', text: 'Who?' }] })
  assert.deepEqual(await w.drawn.of('s'), { 'rqroom123-q0': sealOf('When?'), 'rqother00-q0': sealOf('Who?') })
  assert.doesNotMatch(JSON.stringify(await w.drawnCol.find({}).toArray()), /W(hy|hen|ho)\?/)
  await w.drawn.removeForSlates(['s'])
  assert.equal(await w.drawn.of('s'), null)
})

test('the record says that questions were left out: its public page, the PDF and the bundle', async () => {
  const w = makeWorld()
  const slate = await withAnswers(w)
  await drew(w, slate, ['rqroom123-q1', 'And why at noon?'])
  const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.', withoutQuestions: true })
  const shown = await w.core.get(null, { attestationId: attestation.attestationId })
  assert.match(verifyPage(shown, { nonce: 'n' }), /Left out<\/dt><dd>2 questions people sent from their phones/)
  const pdf = await attestationPdf(attestation, await renderSvgToPng(slateSvg({ nodes: [note('a', 'A')], options: {} }).svg))
  assert.match((await pdfWords(pdf)).join(' '), /2 questions people sent from their phones/)
  const plain = makeWorld()
  const other = await plain.core.attest(person('ana'), { shareId: 'plan', note: 'Checked.' })
  assert.doesNotMatch(verifyPage(await plain.core.get(null, { attestationId: other.attestation.attestationId }), { nonce: 'n' }), /Left out/)
})

test('a slate without such questions is signed byte for byte as before', () => {
  const slate = { shareId: 's', options: { name: 'N' }, nodes: [note('a', 'T'), note(RESULT, '3 (60%)'), note(QUESTION, 'Signed, for no server drew it')] }
  // the bytes a server of before this rule wrote
  const before = canonicalJson({ format: 'slatebox.slate', version: 1, slate: { shareId: 's', name: 'N', options: { name: 'N' }, nodes: slate.nodes } })
  assert.equal(canonicalSlate(slate).text, before)
  assert.equal(canonicalSlate(slate).version, 1)
})

test('a record made before this rule stays valid and unchanged, with the questions it was signed with', async () => {
  // before and after its maker's words were left out: without and with the record of its place
  for (const makersWords of [true, false]) {
    const w = makeWorld()
    const slate = await withAnswers(w)
    slate.options.creationBrief = 'What its maker typed'
    const old = canonicalSlate(slate, { makersWords })
    assert.deepEqual([/why Fridays/.test(old.text), /What its maker typed/.test(old.text)], [true, makersWords])
    const row = { recordVersion: 2, _id: 'attold00000000000000000', slateId: slate._id, shareId: 'plan', orgId: 'org', seq: 1, revision: slate.revision, canonicalVersion: 1, contentHash: old.hash, contentBytes: old.bytes, reviewer: { userId: 'ben', name: 'Ben Ode', ownChange: 'yes' }, reviewedAt: new Date('2026-12-01T10:00:00Z'), note: 'Then.', sources: [], selfReview: true, changedBy: [], previous: GENESIS, publicAtSignOff: false, name: slate.options.name, content: old.text, expiresAt: new Date('2028-12-01T10:00:00Z'), ...(!makersWords && { placeHash: '' }) }
    row.entryHash = recordHash(row)
    row.chain = chainOf(row.previous, row.entryHash)
    await w.store.insert(row)
    const kept = structuredClone(await w.store.byId(row._id))
    const { current, chain, attestations } = await w.core.list(person('ana'), { shareId: 'plan' })
    assert.deepEqual([chain.ok, current.reviewed, current.contentHash, current.canonicalVersion, current.ownChange], [true, true, old.hash, 2, 'no'])
    assert.equal(questionsNotice(attestations[0]), null)
    assert.equal(checkFile(Buffer.from(await w.core.content(person('ana'), row._id)), row.contentHash).how, 'bytes')
    // the hash the page read is that record's, and what is signed now follows it on the chain, without the questions
    const { attestation } = await w.core.attest(person('ana'), { shareId: 'plan', note: 'Again.', expectedHash: current.contentHash, withoutQuestions: true })
    assert.deepEqual([attestation.canonicalVersion, attestation.seq, attestation.previous], [2, 2, row.chain])
    assert.notEqual(attestation.contentHash, old.hash)
    assert.deepEqual(await w.store.byId(row._id), kept)
    const now = await w.store.byId(attestation.attestationId)
    assert.deepEqual([signedAsIs(slate)(kept), signedAsIs(slate)(now)], [true, true])
    await drew(w, slate, ['rqroom123-q3', 'One more?'])
    assert.deepEqual([signedAsIs(slate)(kept), signedAsIs(slate)(now)], [false, false])
    await assert.rejects(w.core.attest(person('ana'), { shareId: 'plan', note: 'Late.', expectedHash: old.hash, withoutQuestions: true }), (e) => e.code === 'slate_changed')
  }
  const bare = { nodes: [] }
  for (const canonicalVersion of [2, 3]) assert.equal(signedAsIs(bare)({ canonicalVersion, contentHash: canonicalSlate(bare).hash }), false, 'a version this server cannot read is never taken for one it can')
})

test('a signed-off version put back brings back all that was signed, and the questions there now stay', () => {
  const version = [note('a', 'Then'), note(RESULT, '3 (60%)'), note('rqroom123-q1', 'Reworded, so signed')]
  const now = [note('a', 'Now'), note(RESULT, '4 (80%)'), note('rqroom123-q1', 'Reworded again'), note('rqroom123-q9', 'Asked since')]
  assert.deepEqual(withQuestionsOf(now, version).map((n) => n.options.text), ['Then', '3 (60%)', 'Reworded, so signed', 'Asked since'])
})
