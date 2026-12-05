// Certificates (web/app/server/credentials): Open Badges 3.0 credentials signed with eddsa-rdfc-2022,
// revocation through a Bitstring Status List, key rotation, the did:web document, the Open Badges 2.0
// copy and the /verify routes. Offline: every network call fails the test, and the only JSON-LD
// contexts are the vendored ones.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import test, { after } from 'node:test'
import { inspect } from 'node:util'
import { memoryMongo } from './memory-mongo.mjs'
import { createKeyRing, fingerprint, fromBase58btc, generateIssuerKey, keyRingFromConfig, publicKeyBytes, rotateKeys } from '../web/app/server/credentials/keys.mjs'
import { createSealedKeyStore, NO_MASTER_KEY } from '../web/app/server/credentials/key-store.mjs'
import { didDocument, didDocumentProblems, didWebDocumentUrl, didWebFromOrigin } from '../web/app/server/credentials/did.mjs'
import { bitAt, decodeList, encodeList, LIST_BITS } from '../web/app/server/credentials/status-list.mjs'
import { canonicalize, checkProof, NotFetched, offlineLoader, OB_V3, OB_V3_EXTENSIONS, signDocument, VC_V2, VENDORED_CONTEXTS } from '../web/app/server/credentials/proofs.mjs'
import { createCredentials, CredentialError, evidenceFromAttestation, NOT_READY } from '../web/app/server/credentials/core.mjs'
import { createCredentialStore } from '../web/app/server/credentials/store.mjs'
import { mountCredentialRoutes } from '../web/app/server/credentials/routes.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'

// No network, ever: a context or key fetched at run time fails here.
const networkCalls = []
const refuse = (what) => (...args) => {
  networkCalls.push(`${what} ${String(args[0]?.href || args[0]?.host || args[0])}`)
  throw new Error(`network call in a credentials test: ${what}`)
}
globalThis.fetch = refuse('fetch')
http.request = refuse('http.request')
http.get = refuse('http.get')
https.request = refuse('https.request')
https.get = refuse('https.get')
net.Socket.prototype.connect = refuse('socket.connect')
after(() => assert.deepEqual(networkCalls, [], 'nothing reached the network'))

const ORIGIN = 'https://app.slatebox.test'
const DID = 'did:web:slatebox.test'
const ISSUER = { did: DID, name: 'Slatebox', url: 'https://slatebox.test' }
const KEY_2025 = generateIssuerKey({ id: 'key-2025', now: new Date('2025-12-01T00:00:00Z') })

function setup({ ring = createKeyRing({ current: KEY_2025 }), issuer = ISSUER, origin = ORIGIN, at = '2026-12-03T12:00:00Z', fetchJson } = {}) {
  let clock = new Date(at)
  let ids = 0
  const state = { ring }
  const collections = { credentials: memoryMongo(), slots: memoryMongo(), lists: memoryMongo() }
  const store = createCredentialStore(collections, { newListId: () => `list${String(++ids).padStart(4, '0')}`, now: () => clock })
  const credentials = createCredentials({
    keyRing: () => state.ring,
    issuer: () => issuer,
    origin: () => origin,
    store,
    now: () => clock,
    newId: () => `cred${String(++ids).padStart(6, '0')}`,
    fetchJson,
  })
  return { credentials, collections, state, setClock: (value) => { clock = new Date(value) } }
}

const COURSE = {
  name: 'Facilitating a retro on a slate',
  description: 'Ran a team retrospective on a shared slate from start to finish.',
  criteria: 'Finished the course, passed its knowledge check and had a retro slate signed off.',
  achievementType: 'Certificate',
  image: 'https://app.slatebox.test/images/slatebox_logo.png',
}
const PERSON = { email: 'Ada@Example.com', name: 'Ada Lovelace' }
const issueOne = (credentials, extra = {}) => credentials.issueCredential({
  achievement: COURSE,
  recipient: PERSON,
  evidence: [evidenceFromAttestation({ origin: ORIGIN, attestationId: 'att1234567', contentHash: 'ab'.repeat(32) })],
  ...extra,
})
const codes = (result) => result.problems.map((p) => p.code)

test('the vendored contexts are the pinned ones, and the loader answers nothing else', async () => {
  const pinned = {
    'https://www.w3.org/ns/credentials/v2': 'bf6fd611e6773d58f649459a45dbbb81f94e8cfd058a756644cd5a4a882c4050',
    'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json': 'e407ae98563c7b4708be4c8198a7f254bc09c131afc68e73d5f90eb0a34c6f7f',
    'https://w3id.org/security/multikey/v1': '91f130b30b6705ee65dfa8f86e74922a74aaa0d5fc8bb35427ec2d607d3ad3eb',
    'https://purl.imsglobal.org/spec/ob/v3p0/extensions.json': 'f9767b4f07e2c92e6c084c34882f67cb335b13f0aface4b9bfc2ea08432a5892',
  }
  for (const { url, sha256, context } of VENDORED_CONTEXTS) {
    const actual = createHash('sha256').update(JSON.stringify(context)).digest('hex')
    assert.equal(actual, sha256, `${url} matches its header`)
    assert.equal(actual, pinned[url], `${url} is the pinned context (new hash ${actual})`)
  }
  const load = offlineLoader({ did: DID, publicKeys: [KEY_2025] })
  assert.ok((await load(VC_V2)).document['@context'])
  assert.equal((await load(`${DID}#key-2025`)).document.publicKeyMultibase, KEY_2025.publicKeyMultibase)
  for (const url of ['https://www.w3.org/2018/credentials/v1', 'https://evil.example/context.json', `${DID}#key-other`, 'did:web:evil.example']) {
    await assert.rejects(load(url), NotFetched, url)
  }
})

test('sign and check: an issued certificate is an Open Badges 3.0 credential that verifies', async () => {
  const { credentials } = setup()
  const { id, url, credential } = await issueOne(credentials, { expires: '2028-12-03T00:00:00Z', ref: 'course:retro/user:u1' })
  assert.equal(url, `${ORIGIN}/credentials/${id}`)
  assert.deepEqual(credential['@context'], [VC_V2, OB_V3, OB_V3_EXTENSIONS])
  assert.deepEqual(credential.type, ['VerifiableCredential', 'OpenBadgeCredential'])
  assert.equal(credential.id, url)
  assert.deepEqual(credential.issuer, { id: DID, type: ['Profile'], name: 'Slatebox', url: 'https://slatebox.test' })
  assert.equal(credential.validFrom, '2026-12-03T12:00:00Z')
  assert.equal(credential.validUntil, '2028-12-03T00:00:00Z')
  const subject = credential.credentialSubject
  assert.deepEqual(subject.type, ['AchievementSubject'])
  assert.deepEqual(subject.achievement.type, ['Achievement'])
  assert.match(subject.achievement.id, /^urn:uuid:[0-9a-f-]{36}$/)
  assert.deepEqual(subject.achievement.criteria, { narrative: COURSE.criteria })
  assert.equal(subject.achievement.achievementType, 'Certificate')
  const email = subject.identifier.find((entry) => entry.identityType === 'emailAddress')
  assert.equal(email.hashed, true)
  assert.equal(email.identityHash, 'sha256$' + createHash('sha256').update('ada@example.com' + email.salt).digest('hex'))
  assert.ok(!JSON.stringify(credential).toLowerCase().includes('ada@example.com'), 'the email address is never in the clear')
  assert.equal(credential.evidence[0].id, `${ORIGIN}/verify/att1234567`)
  assert.equal(credential.credentialStatus.type, 'BitstringStatusListEntry')
  assert.equal(credential.credentialStatus.statusPurpose, 'revocation')
  assert.match(credential.credentialStatus.statusListCredential, new RegExp(`^${ORIGIN}/credentials/status/list\\d+$`))
  assert.equal(credential.proof.type, 'DataIntegrityProof')
  assert.equal(credential.proof.cryptosuite, 'eddsa-rdfc-2022')
  assert.equal(credential.proof.proofPurpose, 'assertionMethod')
  assert.equal(credential.proof.verificationMethod, `${DID}#key-2025`)
  assert.match(credential.proof.proofValue, /^z[1-9A-HJ-NP-Za-km-z]{80,90}$/)

  const check = await credentials.verifyCredential(credential)
  assert.deepEqual(check.problems, [])
  assert.equal(check.ok, true)
  assert.equal(check.revoked, false)
  assert.deepEqual(check.key, { id: `${DID}#key-2025`, retired: null })
  assert.equal(check.summary.achievement.name, COURSE.name)
  assert.equal(check.summary.recipient.name, 'Ada Lovelace')
  assert.equal(check.summary.issuer.id, DID)
  // the same file as uploaded text checks the same
  assert.equal((await credentials.verifyCredential(JSON.stringify(credential))).ok, true)
  assert.deepEqual(await credentials.findByRef('course:retro/user:u1'), [{ id, url, issuedAt: new Date('2026-12-03T12:00:00Z'), revokedAt: null }])
})

test('tampering with any signed part is caught', async () => {
  const { credentials } = setup()
  const { credential } = await issueOne(credentials)
  const edits = {
    'the name': (c) => { c.name = 'Something else' },
    'the achievement': (c) => { c.credentialSubject.achievement.description = 'Did far more.' },
    'the recipient': (c) => { c.credentialSubject.identifier[0].identityHash = 'sha256$' + '0'.repeat(64) },
    'the recipient name': (c) => { c.credentialSubject.identifier[1].identityHash = 'Mallory' },
    'the expiry': (c) => { c.validUntil = '2099-01-01T00:00:00Z' },
    'the evidence': (c) => { c.evidence[0].id = 'https://evil.example/verify/x' },
    'the status entry': (c) => { c.credentialStatus.statusListIndex = '1'; c.credentialStatus.id = c.credentialStatus.statusListCredential + '#1' },
    'the proof value': (c) => { c.proof.proofValue = c.proof.proofValue.slice(0, -2) + (c.proof.proofValue.endsWith('11') ? '22' : '11') },
    'the proof date': (c) => { c.proof.created = '2020-01-01T00:00:00Z' },
  }
  for (const [what, edit] of Object.entries(edits)) {
    const copy = structuredClone(credential)
    edit(copy)
    const check = await credentials.verifyCredential(copy)
    assert.equal(check.ok, false, what)
    assert.ok(codes(check).includes('signature'), `${what}: ${JSON.stringify(check.problems)}`)
  }
  const added = structuredClone(credential)
  added.credentialSubject.achievement.secretTerm = 'not in any context'
  assert.ok(codes(await credentials.verifyCredential(added)).includes('signature'), 'an undefined term is refused (safe mode)')

  const unsigned = structuredClone(credential)
  delete unsigned.proof
  assert.deepEqual(codes(await credentials.verifyCredential(unsigned)), ['no_signature'])
  const otherIssuer = structuredClone(credential)
  otherIssuer.issuer.id = 'did:web:evil.example'
  assert.deepEqual(codes(await credentials.verifyCredential(otherIssuer)), ['other_issuer'])
  const otherKey = structuredClone(credential)
  otherKey.proof.verificationMethod = `${DID}#key-9999`
  assert.deepEqual(codes(await credentials.verifyCredential(otherKey)), ['unknown_key'])

  // a stranger's key, claiming to be this issuer
  const stranger = createKeyRing({ current: generateIssuerKey({ id: 'key-2025' }) })
  const forged = await signDocument((({ proof: _p, ...rest }) => rest)(credential), { ring: stranger, did: DID })
  assert.ok(codes(await credentials.verifyCredential(forged)).includes('signature'))

  for (const [input, code] of [['{not json', 'not_json'], ['[]', 'not_json'], [{ '@context': ['https://www.w3.org/2018/credentials/v1'], type: ['VerifiableCredential'] }, 'not_credential'], [{ '@context': [VC_V2], type: ['VerifiableCredential'] }, 'not_open_badge'], ['x'.repeat(600 * 1024), 'too_large']]) {
    assert.deepEqual(codes(await credentials.verifyCredential(input)), [code])
  }
})

test('dates: not yet valid, and expired', async () => {
  const { credentials, setClock } = setup()
  const { credential } = await issueOne(credentials, { issuedOn: '2026-12-10T00:00:00Z', expires: '2027-01-01T00:00:00Z' })
  assert.deepEqual(codes(await credentials.verifyCredential(credential)), ['not_yet_valid'])
  setClock('2026-12-20T00:00:00Z')
  assert.equal((await credentials.verifyCredential(credential)).ok, true)
  setClock('2027-02-01T00:00:00Z')
  assert.deepEqual(codes(await credentials.verifyCredential(credential)), ['expired'])
})

test('rotation: certificates signed with the old key still check; new ones use the new key', async () => {
  const env = setup()
  const { credential: before } = await issueOne(env.credentials)
  const rotated = rotateKeys({ current: KEY_2025 }, { now: new Date('2026-12-04T00:00:00Z'), id: 'key-2026' })
  assert.equal(rotated.current.id, 'key-2026')
  assert.deepEqual(rotated.retired, [{ id: 'key-2025', publicKeyMultibase: KEY_2025.publicKeyMultibase, created: KEY_2025.created, retired: '2026-12-04T00:00:00.000Z' }])
  assert.equal('secretKeyMultibase' in rotated.retired[0], false, 'a retired key keeps no secret')
  env.state.ring = createKeyRing(rotated)
  env.setClock('2026-12-05T00:00:00Z')

  const old = await env.credentials.verifyCredential(before)
  assert.deepEqual(old.problems, [])
  assert.equal(old.key.id, `${DID}#key-2025`)
  assert.equal(old.key.retired, '2026-12-04T00:00:00.000Z')
  const { credential: after } = await issueOne(env.credentials)
  assert.equal(after.proof.verificationMethod, `${DID}#key-2026`)
  assert.equal((await env.credentials.verifyCredential(after)).ok, true)

  const doc = env.credentials.didDocument()
  assert.deepEqual(doc.verificationMethod.map((m) => m.id), [`${DID}#key-2026`, `${DID}#key-2025`])
  assert.deepEqual(doc.assertionMethod, [`${DID}#key-2026`, `${DID}#key-2025`])

  // the old key signing after it was retired (a leaked copy, say) is refused
  const late = await signDocument((({ proof: _p, ...rest }) => rest)(before), { ring: createKeyRing({ current: KEY_2025 }), did: DID, date: new Date('2026-12-05T00:00:00Z') })
  assert.deepEqual(codes(await env.credentials.verifyCredential(late)), ['key_retired'])

  // a ring refuses a secret that does not match its public key, and two keys with one id
  assert.throws(() => createKeyRing({ current: { ...KEY_2025, publicKeyMultibase: rotated.current.publicKeyMultibase } }), /does not match/)
  assert.throws(() => createKeyRing({ current: rotated.current, retired: [{ id: 'key-2026', publicKeyMultibase: KEY_2025.publicKeyMultibase }] }), /Two keys/)
})

test('revocation: the status list marks it, the check says so, and the 2.0 copy answers 410', async () => {
  const { credentials } = setup()
  const { id, credential } = await issueOne(credentials)
  const { credential: other } = await issueOne(credentials)
  const index = Number(credential.credentialStatus.statusListIndex)
  const listId = credential.credentialStatus.statusListCredential.split('/').pop()

  let list = await credentials.statusListCredential(listId)
  assert.deepEqual(list.type, ['VerifiableCredential', 'BitstringStatusListCredential'])
  assert.equal(list.credentialSubject.type, 'BitstringStatusList')
  assert.equal(list.credentialSubject.statusPurpose, 'revocation')
  assert.equal((await checkProof(list, { did: DID, publicKeys: [KEY_2025] })).verified, true)
  assert.equal(decodeList(list.credentialSubject.encodedList).length, LIST_BITS / 8)
  assert.equal(await credentials.checkStatusList(list, index), false)

  assert.deepEqual(await credentials.revokeCredential(id, { reason: 'Issued to the wrong person.' }), { revoked: true, already: false })
  assert.deepEqual(await credentials.revokeCredential(id), { revoked: true, already: true })
  const check = await credentials.verifyCredential(credential)
  assert.equal(check.ok, false)
  assert.equal(check.revoked, true)
  assert.deepEqual(codes(check), ['revoked'])
  assert.equal((await credentials.verifyCredential(other)).ok, true, 'another certificate is untouched')

  list = await credentials.statusListCredential(listId)
  assert.equal(await credentials.checkStatusList(list, index), true)
  assert.equal(await credentials.checkStatusList(list, Number(other.credentialStatus.statusListIndex)), false)
  const bits = decodeList(list.credentialSubject.encodedList)
  let set = 0
  for (let i = 0; i < LIST_BITS; i += 1) if (bitAt(bits, i)) set += 1
  assert.equal(set, 1)

  const ob2 = await credentials.ob2Assertion(id)
  assert.equal(ob2.status, 410)
  assert.deepEqual(ob2.body, { '@context': 'https://w3id.org/openbadges/v2', id: `${ORIGIN}/credentials/${id}/ob2`, type: 'Assertion', revoked: true, revocationReason: 'Issued to the wrong person.' })
  await assert.rejects(credentials.revokeCredential('nope000'), (error) => error instanceof CredentialError && error.status === 404)
})

test('status list bits: left-most bit first, random places, a list refuses an index outside it', () => {
  const bytes = decodeList(encodeList([0, 9, LIST_BITS - 1]))
  assert.equal(bytes[0], 0x80)
  assert.equal(bytes[1], 0x40)
  assert.equal(bytes.at(-1), 0x01)
  assert.throws(() => encodeList([LIST_BITS]))
  assert.throws(() => decodeList('zabc'))
})

test('the Open Badges 2.0 copy: hosted assertion, badge class and issuer, all on this server', async () => {
  const { credentials } = setup()
  const { id, credential } = await issueOne(credentials, { expires: '2028-01-01T00:00:00Z' })
  const assertion = await credentials.ob2Assertion(id)
  assert.equal(assertion.status, 200)
  const email = credential.credentialSubject.identifier[0]
  assert.deepEqual(assertion.body, {
    '@context': 'https://w3id.org/openbadges/v2',
    type: 'Assertion',
    id: `${ORIGIN}/credentials/${id}/ob2`,
    recipient: { type: 'email', hashed: true, salt: email.salt, identity: email.identityHash },
    badge: `${ORIGIN}/credentials/${id}/ob2/badge`,
    issuedOn: '2026-12-03T12:00:00Z',
    expires: '2028-01-01T00:00:00Z',
    verification: { type: 'hosted' },
    evidence: [{ id: `${ORIGIN}/verify/att1234567`, name: 'Signed-off version', genre: 'Signed-off version', narrative: credential.evidence[0].narrative }],
  })
  const badge = await credentials.ob2BadgeClass(id)
  assert.equal(badge.body.type, 'BadgeClass')
  assert.equal(badge.body.issuer, `${ORIGIN}/credentials/issuer/ob2`)
  assert.equal(badge.body.image, COURSE.image)
  assert.deepEqual(badge.body.criteria, { narrative: COURSE.criteria })
  assert.deepEqual(credentials.ob2Issuer(), { '@context': 'https://w3id.org/openbadges/v2', type: 'Issuer', id: `${ORIGIN}/credentials/issuer/ob2`, name: 'Slatebox', url: 'https://slatebox.test' })
  const byUrl = await credentials.issueCredential({ achievement: COURSE, recipient: { id: 'https://people.example/ada' } })
  assert.deepEqual((await credentials.ob2Assertion(byUrl.id)).body.recipient, { type: 'url', hashed: false, identity: 'https://people.example/ada' })
  const byDid = await credentials.issueCredential({ achievement: COURSE, recipient: { id: 'did:example:ada' } })
  assert.equal((await credentials.ob2Assertion(byDid.id)).status, 404)
})

test('did:web: the document lists public keys only, in the shape resolvers read', () => {
  assert.equal(didWebFromOrigin('https://slatebox.com'), 'did:web:slatebox.com')
  assert.equal(didWebFromOrigin('https://slates.example.org:8443/'), 'did:web:slates.example.org%3A8443')
  assert.equal(didWebDocumentUrl('did:web:slatebox.com'), 'https://slatebox.com/.well-known/did.json')
  assert.equal(didWebDocumentUrl('did:web:slates.example.org%3A8443'), 'https://slates.example.org:8443/.well-known/did.json')
  const rotated = rotateKeys({ current: KEY_2025 }, { id: 'key-2026' })
  const doc = didDocument('did:web:slatebox.com', createKeyRing(rotated).publicKeys())
  assert.deepEqual(doc, {
    '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'],
    id: 'did:web:slatebox.com',
    verificationMethod: [
      { id: 'did:web:slatebox.com#key-2026', type: 'Multikey', controller: 'did:web:slatebox.com', publicKeyMultibase: rotated.current.publicKeyMultibase },
      { id: 'did:web:slatebox.com#key-2025', type: 'Multikey', controller: 'did:web:slatebox.com', publicKeyMultibase: KEY_2025.publicKeyMultibase },
    ],
    assertionMethod: ['did:web:slatebox.com#key-2026', 'did:web:slatebox.com#key-2025'],
  })
  assert.deepEqual(didDocumentProblems(doc, { did: 'did:web:slatebox.com' }), [])
  assert.match(rotated.current.publicKeyMultibase, /^z6Mk/)
  assert.equal(publicKeyBytes(rotated.current.publicKeyMultibase).length, 32)
  assert.match(fingerprint(KEY_2025.publicKeyMultibase), /^([0-9a-f]{4}:){7}[0-9a-f]{4}$/)
  const leaky = structuredClone(doc)
  leaky.verificationMethod[0].secretKeyMultibase = 'z3u2…'
  assert.ok(didDocumentProblems(leaky).some((p) => /private field/.test(p)))
  assert.ok(didDocumentProblems({ ...doc, assertionMethod: [] }).length > 0)
})

test('the full Open Badges 3.0 vocabulary signs and checks with the vendored contexts', async () => {
  // Modeled on the 1EdTech OB 3.0.3 "complete" sample (Profile, Achievement with alignment, result
  // descriptions and creator; AchievementSubject with results; Evidence). The official examples and
  // the 1EdTech validator are not available offline: run the validator by hand on a live certificate.
  const sample = {
    '@context': [VC_V2, OB_V3],
    id: 'http://example.edu/credentials/3732',
    type: ['VerifiableCredential', 'OpenBadgeCredential'],
    name: 'Teamwork Badge',
    description: 'This credential solution supports the use of OBv3 for an assertion.',
    issuer: { id: DID, type: ['Profile'], name: 'Example Corp', url: 'https://www.example.com', email: 'info@example.com' },
    validFrom: '2026-01-01T00:00:00Z',
    validUntil: '2030-01-01T00:00:00Z',
    credentialSubject: {
      id: 'did:example:ebfeb1f712ebc6f1c276e12ec21',
      type: ['AchievementSubject'],
      activityStartDate: '2025-02-01T00:00:00Z',
      activityEndDate: '2025-06-01T00:00:00Z',
      creditsEarned: 42,
      role: 'Major Domo',
      term: 'Fall',
      achievement: {
        id: 'https://example.com/achievements/21st-century-skills/teamwork',
        type: ['Achievement'],
        achievementType: 'Competency',
        name: 'Teamwork',
        description: 'This badge recognizes the development of the capacity to collaborate within a group environment.',
        criteria: { narrative: 'Team members are nominated for this badge by their peers and recognized upon review by Example Corp management.' },
        alignment: [{ type: ['Alignment'], targetName: 'Teamwork', targetUrl: 'https://example.com/frameworks/teamwork', targetFramework: 'Example framework', targetType: 'CFItem', targetCode: 'TW1' }],
        creator: { id: 'https://example.com/issuers/876543', type: ['Profile'], name: 'Example Corp' },
        creditsAvailable: 36,
        fieldOfStudy: 'Research',
        humanCode: 'R1',
        image: { id: 'https://example.com/achievements/teamwork/image', type: 'Image', caption: 'Teamwork' },
        inLanguage: 'en',
        resultDescription: [{ id: 'urn:uuid:f6ab24cd-86e8-4eaf-b8c6-ded74e8fd41c', type: ['ResultDescription'], name: 'Final project grade', resultType: 'LetterGrade', allowedValue: ['A', 'B', 'C', 'D', 'F'], requiredValue: 'C' }],
        tag: ['teamwork', 'collaboration'],
        version: '1.0',
      },
      result: [{ type: ['Result'], resultDescription: 'urn:uuid:f6ab24cd-86e8-4eaf-b8c6-ded74e8fd41c', value: 'B', status: 'Completed' }],
    },
    evidence: [{ id: 'https://example.com/evidence/1', type: ['Evidence'], narrative: 'Led the team retro.', name: 'Retro slate', description: 'The signed-off slate.', genre: 'Slate', audience: 'Managers' }],
  }
  const nquads = await canonicalize(sample, { did: DID, publicKeys: [KEY_2025] })
  assert.match(nquads, /purl\.imsglobal\.org\/spec\/vc\/ob\/vocab\.html#Achievement/)
  const { credentials } = setup()
  const signed = await signDocument(sample, { ring: createKeyRing({ current: KEY_2025 }), did: DID, date: new Date('2026-01-01T00:00:00Z') })
  const check = await credentials.verifyCredential(signed)
  assert.deepEqual(check.problems, [])
  assert.equal(check.summary.achievement.name, 'Teamwork')
})

test('verifying a linked certificate: this server\'s own address is read locally; others through the capped fetch', async () => {
  const fetched = []
  const env = setup({ fetchJson: async (url) => { fetched.push(url); if (url.includes('broken')) throw new Error('The address did not answer.'); return JSON.stringify(stored) } })
  const { url, credential } = await issueOne(env.credentials)
  const stored = credential
  assert.equal((await env.credentials.verifyLinked(url)).ok, true)
  assert.equal((await env.credentials.verifyLinked(`${url}.json`)).ok, true)
  assert.deepEqual(fetched, [], 'its own certificates are never fetched')
  assert.equal((await env.credentials.verifyLinked('https://wallet.example/c/1')).ok, true)
  assert.deepEqual(fetched, ['https://wallet.example/c/1'])
  assert.deepEqual(codes(await env.credentials.verifyLinked('https://broken.example/c')), ['not_reachable'])
  assert.deepEqual(codes(await env.credentials.verifyLinked(`${ORIGIN}/credentials/missing000`)), ['not_found'])
  assert.deepEqual(codes(await env.credentials.verifyLinked('file:///etc/passwd')), ['bad_link'])
})

test('hosted page data for /verify', async () => {
  const { credentials } = setup()
  const { id, credential } = await issueOne(credentials)
  const page = await credentials.hostedPage(id)
  assert.equal(page.found, true)
  assert.equal(page.check.ok, true)
  assert.deepEqual(page.credential, credential)
  assert.deepEqual(page.links, { credential: `${ORIGIN}/credentials/${id}`, openBadges2: `${ORIGIN}/credentials/${id}/ob2`, issuer: DID, statusList: credential.credentialStatus.statusListCredential })
  assert.deepEqual(await credentials.hostedPage('missing000'), { found: false })
  assert.deepEqual(await credentials.hostedPage('../../etc'), { found: false })
})

test('input checks: a certificate needs a named achievement with criteria and a recipient', async () => {
  const { credentials } = setup()
  const bad = [
    [{ achievement: { ...COURSE, name: '' }, recipient: PERSON }, /name and a description/],
    [{ achievement: { ...COURSE, criteria: {} }, recipient: PERSON }, /criteria/],
    [{ achievement: { ...COURSE, achievementType: 'Trophy' }, recipient: PERSON }, /achievement type/],
    [{ achievement: { ...COURSE, image: 'javascript:alert(1)' }, recipient: PERSON }, /image/],
    [{ achievement: COURSE, recipient: { name: 'No address' } }, /email address or an id/],
    [{ achievement: COURSE, recipient: { email: 'not-an-email' } }, /not valid/],
    [{ achievement: COURSE, recipient: PERSON, expires: '2020-01-01' }, /expire after/],
    [{ achievement: COURSE, recipient: PERSON, evidence: [{ id: 'nope' }] }, /evidence id/],
  ]
  for (const [input, message] of bad) await assert.rejects(credentials.issueCredential(input), message)
  const off = setup({ ring: null })
  await assert.rejects(off.credentials.issueCredential({ achievement: COURSE, recipient: PERSON }), (error) => error.status === 503 && error.message === NOT_READY)
  assert.deepEqual(codes(await off.credentials.verifyCredential({ '@context': [VC_V2, OB_V3], type: ['VerifiableCredential', 'OpenBadgeCredential'], issuer: DID })), ['not_ready'])
})

test('a self-hosted server makes its key on first boot, keeps it sealed, and rotates it yearly', async () => {
  const keys = memoryMongo()
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') })
  let clock = new Date('2026-12-03T00:00:00Z')
  const lines = []
  const store = () => createSealedKeyStore({ keys, master, now: () => clock, log: (line) => lines.push(line) })
  const first = await store().load()
  const again = await store().load()
  assert.equal(again.current.publicKeyMultibase, first.current.publicKeyMultibase, 'a later boot keeps the key')
  const [row] = keys.docs()
  assert.equal(row._id, 'issuer')
  assert.equal(row.current.publicKeyMultibase, first.current.publicKeyMultibase)
  assert.deepEqual(Object.keys(row.current.sealed).sort(), ['data', 'iv', 'keyId', 'tag', 'v'])
  assert.ok(!JSON.stringify(row).includes('secretKeyMultibase'), 'the stored row holds no clear secret')

  // two servers starting at once share one key
  const keys2 = memoryMongo()
  const [a, b] = await Promise.all([createSealedKeyStore({ keys: keys2, master }).load(), createSealedKeyStore({ keys: keys2, master }).load()])
  assert.equal(a.current.publicKeyMultibase, b.current.publicKeyMultibase)

  clock = new Date('2027-12-04T00:00:00Z')
  const rotated = await store().load()
  assert.notEqual(rotated.current.publicKeyMultibase, first.current.publicKeyMultibase)
  assert.deepEqual(rotated.retired.map((k) => k.publicKeyMultibase), [first.current.publicKeyMultibase])
  assert.deepEqual(lines, ['made this server\'s certificate signing key', 'rotated this server\'s certificate signing key'])

  const wrong = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString('base64') })
  await assert.rejects(createSealedKeyStore({ keys, master: wrong }).load(), /rotated|Unsupported|auth/i)
  await assert.rejects(createSealedKeyStore({ keys: memoryMongo(), master: null }).load(), { message: NO_MASTER_KEY })
})

test('Cloud\'s key comes from its sealed secret: the environment wins over settings', () => {
  const env2026 = generateIssuerKey({ id: 'key-2026' })
  const settings = { credentials: { signingKey: KEY_2025, retiredKeys: [] } }
  assert.equal(keyRingFromConfig({ settings, env: {} }).current.id, 'key-2025')
  const ring = keyRingFromConfig({ settings: { credentials: { retiredKeys: [{ id: 'key-2025', publicKeyMultibase: KEY_2025.publicKeyMultibase, retired: '2026-12-01' }] } }, env: { SLATEBOX_CREDENTIAL_SIGNING_KEY: JSON.stringify(env2026) } })
  assert.deepEqual(ring.publicKeys().map((k) => k.id), ['key-2026', 'key-2025'])
  assert.equal(keyRingFromConfig({ settings: {}, env: {} }), null)
  let message = ''
  try {
    keyRingFromConfig({ env: { SLATEBOX_CREDENTIAL_SIGNING_KEY: `{${env2026.secretKeyMultibase}` } })
  } catch (error) {
    message = error.message
  }
  assert.match(message, /not the key script's JSON/)
  assert.ok(!message.includes(env2026.secretKeyMultibase), 'an error never repeats the secret')
  assert.equal(keyRingFromConfig({ settings: { credentials: { signingKey: KEY_2025 } }, env: {} }).due(Date.parse('2026-12-02T00:00:00Z')), true, 'a key a year old is due for rotation')
})

// A tiny stand-in for Express: routes by pattern, a response that records what was sent.
function fakeApp() {
  const routes = []
  const add = (method) => (path, handler) => routes.push({ method, keys: [...path.matchAll(/:(\w+)/g)].map((m) => m[1]), pattern: new RegExp('^' + path.replace(/\./g, '\\.').replace(/:(\w+)/g, '([^/]+)') + '$'), handler })
  return {
    get: add('GET'),
    post: add('POST'),
    async request(method, path, body) {
      const route = routes.find((r) => r.method === method && r.pattern.test(path))
      if (!route) return { status: 404, body: null, headers: {} }
      const match = path.match(route.pattern)
      const params = Object.fromEntries(route.keys.map((key, i) => [key, match[i + 1]]))
      const res = { headers: {}, statusCode: 200 }
      res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = value }
      res.status = (code) => { res.statusCode = code; return res }
      res.send = (text) => { res.text = text; return res }
      await route.handler({ params, body, socket: { remoteAddress: '203.0.113.9' }, headers: {} }, res)
      return { status: res.statusCode, body: res.text ? JSON.parse(res.text) : null, headers: res.headers, text: res.text }
    },
  }
}

test('routes: the certificate, its check, the 2.0 copy, the status list, did.json and POST /verify/credential', async () => {
  const self = setup({ issuer: { did: didWebFromOrigin(ORIGIN), name: 'Slatebox at app.slatebox.test', url: ORIGIN } })
  const app = fakeApp()
  const logs = []
  mountCredentialRoutes(app, { credentials: self.credentials, origin: () => ORIGIN, addressOf: () => '203.0.113.9', log: (...line) => logs.push(line) })
  const { id, credential } = await issueOne(self.credentials)

  const got = await app.request('GET', `/credentials/${id}`)
  assert.equal(got.status, 200)
  assert.deepEqual(got.body, credential)
  assert.equal(got.headers['content-type'], 'application/ld+json; charset=utf-8')
  assert.equal(got.headers['access-control-allow-origin'], '*')
  assert.equal((await app.request('GET', `/credentials/${id}/check.json`)).body.check.ok, true)
  assert.equal((await app.request('GET', `/credentials/${id}/ob2`)).body.type, 'Assertion')
  assert.equal((await app.request('GET', `/credentials/${id}/ob2/badge`)).body.type, 'BadgeClass')
  assert.equal((await app.request('GET', '/credentials/issuer/ob2')).body.type, 'Issuer')
  const listId = credential.credentialStatus.statusListCredential.split('/').pop()
  assert.equal((await app.request('GET', `/credentials/status/${listId}`)).body.credentialSubject.type, 'BitstringStatusList')
  assert.equal((await app.request('GET', '/credentials/missing000')).status, 404)
  assert.equal((await app.request('GET', '/credentials/status/missing000')).status, 404)

  const did = await app.request('GET', '/.well-known/did.json')
  assert.equal(did.status, 200)
  assert.equal(did.headers['content-type'], 'application/did+json; charset=utf-8')
  assert.equal(did.body.id, 'did:web:app.slatebox.test')
  assert.deepEqual(didDocumentProblems(did.body, { did: 'did:web:app.slatebox.test' }), [])

  const posted = await app.request('POST', '/verify/credential', { credential })
  assert.equal(posted.body.ok, true)
  assert.equal((await app.request('POST', '/verify/credential', { credential: JSON.stringify(credential) })).body.ok, true)
  assert.equal((await app.request('POST', '/verify/credential', { url: `${ORIGIN}/credentials/${id}` })).body.ok, true)
  assert.equal((await app.request('POST', '/verify/credential', {})).status, 400)

  // Cloud: the issuer is slatebox.com, so the app's own /.well-known/did.json is not the issuer's
  const cloud = setup()
  const cloudApp = fakeApp()
  mountCredentialRoutes(cloudApp, { credentials: cloud.credentials, origin: () => ORIGIN, addressOf: () => '203.0.113.9' })
  assert.equal((await cloudApp.request('GET', '/.well-known/did.json')).status, 404)
  assert.equal((await cloudApp.request('GET', '/credentials/issuer/did.json')).body.id, DID)

  // not set up: 503 in plain words, never a stack
  const off = setup({ ring: null })
  const offApp = fakeApp()
  mountCredentialRoutes(offApp, { credentials: off.credentials, origin: () => ORIGIN, addressOf: () => '203.0.113.9' })
  const notReady = await offApp.request('GET', '/credentials/issuer/did.json')
  assert.equal(notReady.status, 503)
  assert.equal(notReady.body.error.message, NOT_READY)
  assert.equal((await offApp.request('GET', '/.well-known/did.json')).status, 404)

  // a per-address budget
  const tight = fakeApp()
  mountCredentialRoutes(tight, { credentials: self.credentials, origin: () => ORIGIN, addressOf: () => '198.51.100.1', budget: (address, cost, perMinute) => cost <= 2 && perMinute === 120 })
  assert.equal((await tight.request('POST', '/verify/credential', { url: 'https://wallet.example/c/1' })).status, 429)
  assert.deepEqual(logs, [])
})

test('no output ever carries the private key', async () => {
  const printed = []
  const original = { log: console.log, error: console.error, warn: console.warn, info: console.info }
  for (const name of Object.keys(original)) console[name] = (...args) => printed.push(args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 10 }))).join(' '))
  try {
    const keyNow = generateIssuerKey({ id: 'key-2026' })
    const rotated = rotateKeys({ current: keyNow }, { id: 'key-2027' })
    const ring = createKeyRing(rotated)
    const env = setup({ ring, issuer: { did: didWebFromOrigin(ORIGIN), name: 'Slatebox', url: ORIGIN } })
    const app = fakeApp()
    mountCredentialRoutes(app, { credentials: env.credentials, origin: () => ORIGIN, addressOf: () => '203.0.113.9' })
    const { id, credential } = await issueOne(env.credentials)
    await env.credentials.revokeCredential(id)
    const listId = credential.credentialStatus.statusListCredential.split('/').pop()
    const outputs = [
      credential,
      JSON.stringify(ring), inspect(ring, { depth: 10, showHidden: true }), String(ring), Object.keys(ring),
      ring.publicKeys(), env.credentials.didDocument(),
      await env.credentials.verifyCredential(credential), await env.credentials.hostedPage(id),
      await env.credentials.statusListCredential(listId), await env.credentials.ob2Assertion(id), await env.credentials.ob2BadgeClass(id), env.credentials.ob2Issuer(),
      env.collections.credentials.docs(), env.collections.slots.docs(), env.collections.lists.docs(),
    ]
    for (const path of ['/.well-known/did.json', '/credentials/issuer/did.json', '/credentials/issuer/ob2', `/credentials/${id}`, `/credentials/${id}/check.json`, `/credentials/${id}/ob2`, `/credentials/${id}/ob2/badge`, `/credentials/status/${listId}`]) outputs.push((await app.request('GET', path)).text)
    outputs.push((await app.request('POST', '/verify/credential', { credential })).text)
    const sealedKeys = memoryMongo()
    await createSealedKeyStore({ keys: sealedKeys, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64') }) }).load()
    outputs.push(sealedKeys.docs())

    const everything = outputs.map((value) => (typeof value === 'string' ? value : JSON.stringify(value))).join('\n') + '\n' + printed.join('\n')
    for (const secret of [keyNow.secretKeyMultibase, rotated.current.secretKeyMultibase, KEY_2025.secretKeyMultibase]) {
      assert.ok(!everything.includes(secret), 'no secret key in any output')
      const seed = fromBase58btc(secret.slice(1)).subarray(2)
      for (const form of [seed.toString('hex'), seed.toString('base64'), seed.toString('base64url')]) assert.ok(!everything.includes(form), 'no raw seed in any output')
    }
    assert.ok(!/secretKey|privateKey|"d":/i.test(everything), 'no private-key field in any output')
  } finally {
    Object.assign(console, original)
  }
})

test('JSON-LD tricks: a signed value moved to another key, an inline or nested context, or a keyword is refused', async () => {
  const { credentials, setClock } = setup()
  const { id, credential } = await issueOne(credentials, { expires: '2027-01-01T00:00:00Z' })
  await credentials.revokeCredential(id)
  setClock('2028-01-01T00:00:00Z')
  assert.deepEqual(codes(await credentials.verifyCredential(credential)), ['expired', 'revoked'])

  // The attack: validUntil and credentialStatus renamed through an inline context to the same IRIs.
  // The RDF (so the signature) is unchanged, but a check reading JSON keys would see no expiry and no status.
  const renamed = structuredClone(credential)
  renamed['@context'] = [...renamed['@context'], {
    '@version': 1.1,
    endsAt: { '@id': 'https://www.w3.org/2018/credentials#validUntil', '@type': 'http://www.w3.org/2001/XMLSchema#dateTime' },
    st: { '@id': 'https://www.w3.org/2018/credentials#credentialStatus', '@type': '@id' },
  }]
  renamed.endsAt = renamed.validUntil
  renamed.st = renamed.credentialStatus
  delete renamed.validUntil
  delete renamed.credentialStatus
  assert.equal((await checkProof(renamed, { did: DID, publicKeys: [KEY_2025] })).verified, true, 'the signature alone does not catch it')
  const caught = await credentials.verifyCredential(renamed)
  assert.equal(caught.ok, false)
  assert.deepEqual(codes(caught), ['unexpected_shape'])

  const nested = structuredClone(credential)
  nested.credentialSubject['@context'] = { extra: 'https://example.com/extra' }
  assert.deepEqual(codes(await credentials.verifyCredential(nested)), ['unexpected_shape'])
  const keyword = structuredClone(credential)
  keyword.credentialSubject.achievement.name = { '@value': keyword.credentialSubject.achievement.name }
  assert.deepEqual(codes(await credentials.verifyCredential(keyword)), ['unexpected_shape'])
  const other = structuredClone(credential)
  other['@context'] = [VC_V2, 'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.2.json']
  assert.deepEqual(codes(await credentials.verifyCredential(other)), ['unexpected_shape'])
  const inlineOnly = structuredClone(credential)
  inlineOnly['@context'] = [VC_V2, OB_V3, { '@version': 1.1 }]
  assert.deepEqual(codes(await credentials.verifyCredential(inlineOnly)), ['unexpected_shape'])
  const deep = structuredClone(credential)
  let at = deep.credentialSubject
  for (let i = 0; i < 5000; i += 1) at = (at.more = {})
  assert.deepEqual(codes(await credentials.verifyCredential(deep)), ['unexpected_shape'], 'a very deep file is refused, not a crash')
})

test('revocation also reads the stored copy, and a retired key with no proof date counts as used after retirement', async () => {
  const env = setup()
  const { id, credential } = await issueOne(env.credentials)
  // A revocation recorded on the certificate itself is enough, whatever its status entry says.
  await env.collections.credentials.updateOne({ _id: id }, { $set: { revokedAt: new Date('2026-12-03T13:00:00Z') } })
  assert.deepEqual(codes(await env.credentials.verifyCredential(credential)), ['revoked'])

  const rotated = rotateKeys({ current: KEY_2025 }, { now: new Date('2026-12-04T00:00:00Z'), id: 'key-2026' })
  const signed = await signDocument({
    '@context': [VC_V2, OB_V3],
    id: `${ORIGIN}/credentials/nodate0001`,
    type: ['VerifiableCredential', 'OpenBadgeCredential'],
    issuer: { id: DID, type: ['Profile'], name: 'Slatebox' },
    validFrom: '2026-12-03T00:00:00Z',
    credentialSubject: { type: ['AchievementSubject'], id: 'did:example:someone', achievement: { id: 'urn:uuid:7d9a3a52-9f1c-4f40-9a43-5b1f2f2e6f11', type: ['Achievement'], name: 'A', description: 'B', criteria: { narrative: 'C' } } },
  }, { ring: createKeyRing({ current: KEY_2025 }), did: DID, date: null })
  assert.equal(signed.proof.created, undefined, 'signed with no proof date')
  const after = setup({ ring: createKeyRing(rotated), at: '2026-12-05T00:00:00Z' })
  const result = await after.credentials.verifyCredential(signed)
  assert.deepEqual(codes(result), ['key_retired'], 'no proof date on a retired key is flagged')
})
