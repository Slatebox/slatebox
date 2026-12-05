// Learn certificates as Open Badges 3.0 credentials (W3C VC Data Model 2.0, type OpenBadgeCredential): completing a
// course issues one, signed by the issuer's key (eddsa-rdfc-2022), linked both ways with the course's hash-chain
// record; /verify checks it (verified, tampered, revoked) and offers the JSON and the badge with it baked in; LinkedIn's
// add-to-profile link is filled in; an agent never earns one; and an issued credential validates against the 1EdTech
// OB 3.0 JSON schema (vendored in scripts/fixtures/ob3, the JSON-LD adaptation of
// ob_v3p0_achievementcredential_schema.json), as does the test vector. Offline: the test key is made here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import Ajv2019 from 'ajv/dist/2019.js'
import addFormats from 'ajv-formats'
import { routesFor, TEST_ISSUER, TEST_KEY, world } from './learn-test-world.mjs'
import { certificatePdf, linkedInAddUrl, SLATEBOX_LINKEDIN_ORGANIZATION_ID } from '../web/app/server/learn/certificate-render.mjs'
import { authorIssuerName, CREDENTIAL_REF, initialsOf, ISSUED_ON } from '../web/app/server/learn/certificates.mjs'
import { checkProof, OB_V3, OB_V3_EXTENSIONS, VC_V2 } from '../web/app/server/credentials/proofs.mjs'
import { signerOf } from '../web/app/server/credentials/core.mjs'
import { bakePng, bakeSvg, crc32, unbakePng, unbakeSvg } from '../web/app/server/credentials/bake.mjs'
import { recordHash, verifyRecords } from '../web/app/server/attestations/core.mjs'

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/ob3/${name}`, import.meta.url), 'utf8'))
const ajv = new Ajv2019({ strict: false, allErrors: true })
addFormats(ajv)
const validateOb3 = ajv.compile(fixture('ob_v3p0_achievementcredential_schema.json'))
const schemaErrors = (credential) => (validateOb3(credential) ? [] : validateOb3.errors.map((e) => `${e.instancePath} ${e.message}`))
// A 1x1 PNG (the route's renderer is faked in the tests).
// How pdf-lib writes a standard-font string into a page: hex, upper case; pageText: a PDF's page streams, inflated.
const pdfText = (text) => `<${Buffer.from(text, 'latin1').toString('hex').toUpperCase()}>`
function pageText(pdf) {
  const out = []
  let at = 0
  for (;;) {
    const start = pdf.indexOf('stream', at)
    if (start < 0) break
    const from = start + (pdf[start + 6] === 0x0d ? 8 : 7)
    const end = pdf.indexOf('endstream', from)
    if (end < 0) break
    try { out.push(inflateSync(pdf.subarray(from, end)).toString('latin1')) } catch { out.push(pdf.subarray(from, end).toString('latin1')) }
    at = end + 9
  }
  return out.join('\n')
}
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

async function certified({ signing = true } = {}) {
  const t = await world({ signing })
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
  await t.read(t.person('hal'))
  const after = await t.submit(t.person('hal'), 2)
  assert.equal(after.credential.issuedNow, true)
  return { t, id: after.credential.certificateId }
}

test('issue -> verify: completing a course issues a signed OB 3.0 credential, linked with its hash-chain record', async () => {
  const { t, id } = await certified()
  const [row] = t.certCollection.docs()
  // the record keeps its hash chain, unchanged by the link to the credential (outside its hash)
  assert.equal(row.entryHash, recordHash(row))
  assert.equal(verifyRecords([row], { now: t.clock.now(), logged: null }).ok, true)
  assert.match(row.credential.id, /^vc\d{8}$/)
  assert.equal(row.credential.url, `https://app.example/credentials/${row.credential.id}`)
  // the credential, as get_certificate (MCP) returns it
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  const vc = certificate.credentialJson
  assert.deepEqual(vc['@context'], [VC_V2, OB_V3, OB_V3_EXTENSIONS])
  assert.deepEqual(vc.type, ['VerifiableCredential', 'OpenBadgeCredential'])
  assert.equal(vc.issuer.id, TEST_ISSUER.did)
  assert.deepEqual([vc.proof.type, vc.proof.cryptosuite, vc.proof.proofPurpose, vc.proof.verificationMethod], ['DataIntegrityProof', 'eddsa-rdfc-2022', 'assertionMethod', `${TEST_ISSUER.did}#key-test`])
  assert.equal(vc.validFrom, certificate.issuedAt.replace(/\.\d{3}Z$/, 'Z'))
  const { achievement } = vc.credentialSubject
  assert.deepEqual([achievement.id, achievement.name, achievement.achievementType, achievement.version], [`urn:slatebox:course:${t.projectId}`, 'AI 2010-2026 basics', 'CertificateOfCompletion', '1'])
  assert.match(achievement.description, /AI 2010-2026/)
  assert.ok(achievement.criteria.narrative)
  assert.match(achievement.image.id, /^data:image\/svg\+xml;base64,/)
  assert.ok(Buffer.from(achievement.image.id.split(',')[1], 'base64').toString().includes('#7c3aed'), 'the course badge art')
  assert.deepEqual(achievement.otherIdentifier.map((e) => e.identifierType), ['systemId', 'ext:CourseContentHash'])
  assert.equal(achievement.otherIdentifier[1].identifier, `sha256:${certificate.course.contentHash}`)
  // the learner: a salted hash of their email address (never the address), and their name as /verify shows it
  const email = vc.credentialSubject.identifier.find((e) => e.identityType === 'emailAddress')
  assert.deepEqual([email.hashed, email.type], [true, 'IdentityObject'])
  assert.equal(email.identityHash, 'sha256$' + createHash('sha256').update('hal@example.com' + email.salt).digest('hex'))
  assert.ok(!JSON.stringify(vc).includes('hal@example.com'))
  assert.equal(vc.credentialSubject.identifier.find((e) => e.identityType === 'name').identityHash, 'Hal')
  // linked both ways: the credential's evidence is the record's /verify address and hash
  assert.equal(vc.evidence[0].id, `https://app.example/verify/${id}`)
  assert.ok(vc.evidence[0].narrative.includes(row.entryHash) && vc.evidence[0].narrative.includes(row.chain))
  assert.deepEqual((await t.credentials.findByRef(CREDENTIAL_REF(id))).map((c) => c.id), [row.credential.id])
  // verified against the issuer's published key
  assert.deepEqual(certificate.credentialCheck, { ok: true, revoked: false, signedBy: 'slatebox.test', issuer: TEST_ISSUER.did, key: `${TEST_ISSUER.did}#key-test`, problems: [] })
  assert.equal((await checkProof(vc, { did: TEST_ISSUER.did, publicKeys: [TEST_KEY] })).verified, true)
  // once: reading progress again issues no second credential
  await t.run(t.person('hal'), 'learn.progress', { projectId: t.projectId })
  assert.equal((await t.vcCollections.credentials.find({}).toArray()).length, 1)

  // /verify: who, what, when, and "Verified · signed by ..."
  const call = routesFor(t)
  const page = await call('/verify/:id', { id })
  for (const words of ['Verified · signed by slatebox.test', 'Hal earned AI 2010-2026 basics', 'AI 2010-2026, version 1', 'Open Badges 3.0', 'Download the credential (JSON)', 'Badge with credential (PNG)', 'Badge with credential (SVG)', 'Add to LinkedIn']) assert.ok(page.body.includes(words), words)
  const json = await call('/verify/:id/credential.:ext', { id, ext: 'json' })
  assert.deepEqual([json.statusCode, json.kind], [200, 'application/vc+ld+json'])
  assert.match(json.headers['Content-Disposition'], /^attachment; filename="ai-2010-2026-basics-cert\d+\.json"$/)
  assert.deepEqual(JSON.parse(json.body), vc)
  // the badge with the credential baked in (OB 3.0 baking): the same credential comes out, and it still verifies
  const svg = await call('/verify/:id/credential.:ext', { id, ext: 'svg' })
  assert.equal(svg.kind, 'image/svg+xml')
  assert.match(svg.body, /^<svg xmlns:openbadges="https:\/\/purl\.imsglobal\.org\/ob\/v3p0"/)
  assert.deepEqual(JSON.parse(unbakeSvg(svg.body)), vc)
  const png = await call('/verify/:id/credential.:ext', { id, ext: 'png' })
  assert.equal(png.kind, 'image/png')
  const fromPng = JSON.parse(unbakePng(png.body))
  assert.deepEqual(fromPng, vc)
  assert.equal((await t.credentials.verifyCredential(fromPng)).ok, true)
  assert.equal((await call('/verify/:id/credential.:ext', { id, ext: 'gif' })).statusCode, 404)
  assert.equal((await call('/verify/:id/credential.:ext', { id: 'certnope0000000000000', ext: 'json' })).statusCode, 404)
  // what anyone reads at /verify/<id>.json says the same
  const record = await call('/verify/:id.json', { id })
  assert.deepEqual([record.body.credentialCheck.ok, record.body.credential.json], [true, `https://app.example/verify/${id}/credential.json`])
  assert.equal(signerOf('did:web:slatebox.com'), 'slatebox.com')
})

test('a tampered credential fails: a changed achievement, recipient or date, also inside a baked badge', async () => {
  const { t, id } = await certified()
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  const vc = certificate.credentialJson
  const tamper = [
    (c) => { c.credentialSubject.achievement.name = 'Senior AI historian' },
    (c) => { c.credentialSubject.identifier[1].identityHash = 'Mallory' },
    (c) => { c.validFrom = '2020-01-01T00:00:00Z' },
    (c) => { c.credentialSubject.achievement.version = '9' },
  ]
  for (const change of tamper) {
    const copy = structuredClone(vc)
    change(copy)
    const check = await t.credentials.verifyCredential(copy)
    assert.equal(check.ok, false)
    assert.ok(check.problems.some((p) => p.code === 'signature'), JSON.stringify(check.problems))
  }
  // signed by a key the issuer does not publish: refused
  const stranger = structuredClone(vc)
  stranger.proof.verificationMethod = `${TEST_ISSUER.did}#key-other`
  assert.ok((await t.credentials.verifyCredential(stranger)).problems.some((p) => p.code === 'unknown_key'))
  // inside a baked badge: what comes out is checked like any file
  const baked = bakeSvg('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>', { ...vc, name: 'Changed' })
  assert.equal((await t.credentials.verifyCredential(unbakeSvg(baked))).ok, false)
  const bakedPng = bakePng(PNG_1X1, { ...vc, validFrom: '2020-01-01T00:00:00Z' })
  assert.equal((await t.credentials.verifyCredential(unbakePng(bakedPng))).ok, false)
})

test('revocation: a course manager revokes; /verify and the credential say revoked; others may not; it is not issued again', async () => {
  const { t, id } = await certified()
  const projectId = t.projectId
  // the learner, and a viewer of the project, may not revoke
  await assert.rejects(t.run(t.person('hal'), 'learn.revokeCertificate', { certificateId: id }), { status: 403 })
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'eve', role: 'editor' })
  await assert.rejects(t.run(t.person('eve'), 'learn.revokeCertificate', { certificateId: id }), { status: 403 })
  await assert.rejects(t.run(t.guest('gina'), 'learn.revokeCertificate', { certificateId: id }))
  // the owner revokes, with a reason
  const out = await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: id, reason: 'Issued in error.' })
  assert.deepEqual([out.already, out.certificate.revoked], [false, true])
  assert.ok(out.certificate.revokedAt)
  assert.equal((await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: id })).already, true)
  const entry = t.issued.find((e) => e.action === 'learn.credential_revoked')
  assert.deepEqual([entry.target.id, entry.details.certificateId], [projectId, id])
  // the credential: its bit in the status list, and the check says revoked
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  assert.deepEqual([certificate.revoked, certificate.credentialCheck.ok, certificate.credentialCheck.revoked], [true, false, true])
  const vc = certificate.credentialJson
  const listId = vc.credentialStatus.statusListCredential.split('/').pop()
  const list = await t.credentials.statusListCredential(listId)
  assert.equal(await t.credentials.checkStatusList(list, Number(vc.credentialStatus.statusListIndex)), true)
  // the record's chain still checks: revocation is outside its hash
  assert.equal(certificate.chainOk, true)
  // /verify
  const call = routesFor(t)
  const page = await call('/verify/:id', { id })
  assert.ok(page.body.includes('Revoked on'), 'revoked status')
  assert.ok(page.body.includes('This certificate was revoked by its issuer.'))
  assert.ok(!page.body.includes('Verified ·'))
  assert.ok(!page.body.includes('Add to LinkedIn'))
  // the Learners report says so
  const report = await t.run(t.person('ana'), 'learn.report', { projectId })
  assert.equal(report.learners.find((r) => r.userId === 'hal').revoked, true)
  // completing the course again never issues it again on its own
  await t.submit(t.person('hal'), 2)
  const p = await t.run(t.person('hal'), 'learn.progress', { projectId })
  assert.equal(t.certCollection.docs().length, 1)
  assert.equal(p.progress.credential?.issuedNow ?? false, false)
})

test('an agent attempt never issues a certificate or a credential, not even on a one-step course', async () => {
  // the graded check passed by an agent's token for hal
  const t = await world()
  const projectId = t.projectId
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'hal', role: 'viewer' })
  await t.read(t.person('hal'))
  const viaAgent = await t.submit(t.token('hal'), 2)
  assert.equal(viaAgent.credential, null)
  assert.equal(t.certCollection.docs().length, 0)
  assert.equal((await t.vcCollections.credentials.find({}).toArray()).length, 0)

  // a one-step course (one lesson, no check): an agent reading it for hal earns nothing
  const one = await t.run(t.person('ana'), 'projects.create', { name: 'One step' })
  await t.w.slate('les1', 'ana', one.projectId, { revision: 1 })
  await t.run(t.person('ana'), 'learn.setCourse', { projectId: one.projectId, course: { title: 'One step', path: [{ stepId: 'only', kind: 'read', slateId: 'les1', title: 'The only lesson' }] } })
  await t.run(t.person('ana'), 'learn.publishCourse', { projectId: one.projectId })
  await t.run(t.person('ana'), 'projects.share', { projectId: one.projectId, userId: 'hal', role: 'viewer' })
  const agent = t.token('hal')
  await t.run(agent, 'learn.markSeen', { projectId: one.projectId, stepId: 'only', event: 'open' })
  t.clock.add(21_000)
  const seen = await t.run(agent, 'learn.markSeen', { projectId: one.projectId, stepId: 'only', event: 'stay' })
  assert.equal(seen.progress.credential, null)
  assert.equal((await t.run(agent, 'learn.progress', { projectId: one.projectId })).progress.credential, null)
  // hal reading progress himself: the step was the agent's, so still nothing
  assert.equal((await t.run(t.person('hal'), 'learn.progress', { projectId: one.projectId })).progress.credential, null)
  assert.equal(t.certCollection.docs().length, 0)
  assert.equal((await t.vcCollections.credentials.find({}).toArray()).length, 0)
  // hal opens and reads it himself: now he earns it, with its credential
  await t.run(t.person('hal'), 'learn.markSeen', { projectId: one.projectId, stepId: 'only', event: 'open' })
  t.clock.add(21_000)
  const own = await t.run(t.person('hal'), 'learn.markSeen', { projectId: one.projectId, stepId: 'only', event: 'stay' })
  assert.equal(own.progress.credential.issuedNow, true)
  assert.equal((await t.vcCollections.credentials.find({}).toArray()).length, 1)
  // a guest never earns one; certify refuses an agent outright
  const drive = await t.w.projects.findOne({ _id: one.projectId })
  const refused = await t.learn.certificates.certify({ drive, course: drive.course, learner: { userId: 'hal', guestId: null, key: 'user:hal' }, steps: {}, via: 'agent' })
  assert.equal(refused.refused, 'agent_attempt')
})

test('Add to LinkedIn: the add-to-profile certification link, with Slatebox\'s organizationId, name, date, certUrl and certId', async () => {
  const { t, id } = await certified()
  const row = t.certCollection.docs()[0]
  // a Slatebox library course (the server's flag in the record): Slatebox's LinkedIn page
  const view = t.learn.certificates.view({ ...row, issuer: 'Slatebox', issuedBy: { kind: 'library' } })
  const url = new URL(view.linkedInUrl)
  assert.equal(url.origin + url.pathname, 'https://www.linkedin.com/profile/add')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    startTask: 'CERTIFICATION_NAME',
    name: 'AI 2010-2026 basics',
    organizationId: '10812745',
    issueYear: '2026',
    issueMonth: '12',
    certUrl: `https://app.example/verify/${id}`,
    certId: id,
  })
  assert.equal(SLATEBOX_LINKEDIN_ORGANIZATION_ID, '10812745')
  // the name "Slatebox" alone is never Slatebox's page: only the library flag is
  const named = new URL(t.learn.certificates.view({ ...row, issuer: 'Slatebox' }).linkedInUrl)
  assert.deepEqual([named.searchParams.get('organizationName'), named.searchParams.get('organizationId')], ['Slatebox', null])
  // a team's course names the team
  const team = new URL(t.learn.certificates.view(row).linkedInUrl)
  assert.deepEqual([team.searchParams.get('organizationName'), team.searchParams.get('organizationId')], ['Team One', null])
  // a lapsing one carries its expiry; a bad organization id is never put in the link
  const lapsing = new URL(linkedInAddUrl({ ...view, expiresAt: '2027-06-03T00:00:00Z' }, { organizationId: '10812745' }))
  assert.deepEqual([lapsing.searchParams.get('expirationYear'), lapsing.searchParams.get('expirationMonth')], ['2027', '6'])
  assert.equal(new URL(linkedInAddUrl(view, { organizationId: '12&x=1' })).searchParams.get('organizationId'), null)
  // a plain link only: nothing in the certificates code calls LinkedIn
  const source = readFileSync(new URL('../web/app/server/learn/certificates.mjs', import.meta.url), 'utf8') + readFileSync(new URL('../web/app/server/learn/certificate-render.mjs', import.meta.url), 'utf8')
  assert.ok(!/fetch\(|https?\.request|api\.linkedin/.test(source))
})

test('interop: an issued credential validates against the 1EdTech OB 3.0 JSON schema; so does the test vector, which verifies', async () => {
  const { t, id } = await certified()
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  assert.deepEqual(schemaErrors(certificate.credentialJson), [])
  // the schema is the 1EdTech one, and it does refuse what is not an OB 3.0 credential
  assert.equal(validateOb3.schema.$id, 'https://purl.imsglobal.org/spec/ob/v3p0/schema/json/ob_v3p0_achievementcredential_schema.json')
  const broken = structuredClone(certificate.credentialJson)
  delete broken.credentialSubject
  assert.notDeepEqual(schemaErrors(broken), [])
  // the test vector (scripts/fixtures/ob3/test-vector.json): a credential issued by this code with a throwaway key whose
  // private half was discarded; anyone checks it with the public key alone
  const vector = fixture('test-vector.json')
  assert.deepEqual(schemaErrors(vector.credential), [])
  const publicKeys = [{ id: vector.keyId, publicKeyMultibase: vector.publicKeyMultibase }]
  assert.equal((await checkProof(vector.credential, { did: vector.did, publicKeys })).verified, true)
  const changed = structuredClone(vector.credential)
  changed.credentialSubject.achievement.name = 'Something else'
  assert.equal((await checkProof(changed, { did: vector.did, publicKeys })).verified, false)
  // the vector's salted identity hash is OB 3.0's: sha256$ + SHA-256(address + salt)
  const email = vector.credential.credentialSubject.identifier.find((e) => e.identityType === 'emailAddress')
  assert.equal(email.identityHash, 'sha256$' + createHash('sha256').update(vector.recipientEmail + email.salt).digest('hex'))
})

test('baking: one iTXt chunk before IEND (replaced, never doubled), a valid CRC; the SVG keeps its markup', () => {
  const vc = { '@context': [VC_V2, OB_V3], id: 'urn:x', name: 'a ]]> b' }
  const once = bakePng(PNG_1X1, vc)
  const twice = bakePng(once, { ...vc, id: 'urn:y' })
  assert.equal(JSON.parse(unbakePng(twice)).id, 'urn:y')
  assert.equal(twice.toString('latin1').split('openbadgecredential').length - 1, 1)
  assert.equal(twice.subarray(-12, -8).readUInt32BE(0), 0)
  assert.equal(twice.toString('latin1', twice.length - 8, twice.length - 4), 'IEND')
  // each chunk's CRC checks
  let at = 8
  while (at < twice.length) {
    const length = twice.readUInt32BE(at)
    assert.equal(crc32(twice.subarray(at + 4, at + 8 + length)), twice.readUInt32BE(at + 8 + length))
    at += 12 + length
  }
  assert.equal(unbakePng(PNG_1X1), null)
  assert.throws(() => bakePng(Buffer.from('nope'), vc))
  const svg = bakeSvg('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>', vc)
  assert.equal(JSON.parse(unbakeSvg(svg)).name, 'a ]]> b')
  assert.ok(svg.includes('<circle r="1"/>'))
  assert.equal(JSON.parse(unbakeSvg(bakeSvg(svg, { ...vc, id: 'urn:z' }))).id, 'urn:z')
  assert.equal(bakeSvg(svg, vc).split('<openbadges:credential>').length - 1, 1)
})

test('no signing key: the certificate is the record alone, and the learner gets the credential once signing is on', async () => {
  const { t, id } = await certified({ signing: false })
  const page = await routesFor(t)('/verify/:id', { id })
  assert.ok(!page.body.includes('Verified ·'))
  assert.ok(page.body.includes('Download the badge (SVG)'))
  assert.equal((await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })).certificate.credential, null)
  // the key arrives: hal reading his own certificate gets its credential
  t.ring.current = (await import('../web/app/server/credentials/keys.mjs')).createKeyRing({ current: TEST_KEY })
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  assert.equal(certificate.credentialCheck.ok, true)
  // someone else reading it never issues it
  assert.equal((await t.vcCollections.credentials.find({}).toArray()).length, 1)
})

// Review of the signed certificates (2026-12-03): the subject, students, and revocation without a key or mid-issue.
test('the subject never carries a DID from the profile: a browser writes its own profile, so it is unproven', async () => {
  const t = await world()
  await t.w.users.updateOne({ _id: 'hal' }, { $set: { 'profile.did': 'did:web:someone-else.example' } })
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
  await t.read(t.person('hal'))
  const after = await t.submit(t.person('hal'), 2)
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: after.credential.certificateId })
  assert.equal(certificate.credentialJson.credentialSubject.id, undefined)
  assert.ok(!JSON.stringify(certificate.credentialJson).includes('someone-else.example'))
})

test('a student under 13 (or of unknown age) gets the record alone, never a signed credential; a student 13 or over gets one', async () => {
  for (const [ageBand, signed] of [['under13', false], ['unknown', false], [undefined, false], ['13-17', true]]) {
    const t = await world()
    await t.w.users.updateOne({ _id: 'hal' }, { $set: { classroom: { student: true, source: 'clever', ...(ageBand && { ageBand }) } } })
    await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
    await t.read(t.person('hal'))
    const after = await t.submit(t.person('hal'), 2)
    assert.equal(after.credential.issuedNow, true, String(ageBand))
    const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: after.credential.certificateId })
    assert.equal(Boolean(certificate.credential), signed, String(ageBand))
    assert.equal((await t.vcCollections.credentials.find({}).toArray()).length, signed ? 1 : 0, String(ageBand))
  }
})

test('revoking with the signing key off still sets the credential\'s bit, so every verifier sees it once the key is back', async () => {
  const { t, id } = await certified()
  const keyRing = t.ring.current
  t.ring.current = null
  await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: id })
  t.ring.current = keyRing
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  assert.deepEqual([certificate.revoked, certificate.credentialCheck.ok, certificate.credentialCheck.revoked], [true, false, true])
  const stored = await t.vcCollections.credentials.findOne({ _id: certificate.credential.id })
  assert.ok(stored.revokedAt)
})

test('a certificate revoked while its credential is being issued has that credential revoked too', async () => {
  const { t, id } = await certified({ signing: false })
  t.ring.current = (await import('../web/app/server/credentials/keys.mjs')).createKeyRing({ current: TEST_KEY })
  const issue = t.credentials.issueCredential
  t.credentials.issueCredential = async (input) => {
    await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: id })
    return issue(input)
  }
  // the read that raced the revoke links nothing; the next read says revoked, with no live credential
  assert.equal((await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })).certificate.credential, null)
  t.credentials.issueCredential = issue
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  assert.equal(certificate.revoked, true)
  assert.equal(certificate.credential, null)
  const made = await t.vcCollections.credentials.find({}).toArray()
  assert.equal(made.length, 1)
  assert.ok(made[0].revokedAt, 'the credential issued meanwhile is revoked')
  assert.equal((await t.credentials.verifyCredential(made[0].credential)).revoked, true)
})

// ---- who issued it: Slatebox's own library courses only; every other course names its author ----------------------

const LIBRARY_ITEM = 'builtin-course-ai-2010-2026'

// A world whose course is changed first (its drive, as only the server writes it), then hal takes it and earns it.
async function earnedOn(change = async () => {}, options = {}) {
  const t = await world(options)
  await change(t)
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
  await t.read(t.person('hal'))
  const after = await t.submit(t.person('hal'), 2)
  assert.equal(after.credential.issuedNow, true)
  const id = after.credential.certificateId
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  const record = (await routesFor(t)('/verify/:id.json', { id })).body
  const page = (await routesFor(t)('/verify/:id', { id })).body
  return { t, id, certificate, vc: certificate.credentialJson, record, page, linked: new URL(record.linkedInUrl), row: t.certCollection.docs()[0] }
}
const personal = async (t) => { await t.w.projects.updateOne({ _id: t.projectId }, { $set: { orgId: null } }) }
const library = async (t) => {
  await t.libraryItems.insertOne({ _id: LIBRARY_ITEM, kind: 'course', origin: 'builtin', status: 'published' })
  await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: LIBRARY_ITEM } } })
}
const retitle = (title) => async (t) => {
  const drive = await t.w.projects.findOne({ _id: t.projectId })
  await t.w.projects.updateOne({ _id: t.projectId }, { $set: { course: { ...drive.course, title, badge: { ...drive.course.badge, name: title } } } })
}

test('a library course is issued by Slatebox (its LinkedIn page); a user\'s course by its author, signed by slatebox all the same', async () => {
  // Slatebox's library course: the server's flag on the drive
  const lib = await earnedOn(library)
  assert.deepEqual([lib.row.issuer, lib.row.issuedBy], ['Slatebox', { kind: 'library' }])
  assert.equal(lib.row.entryHash, recordHash(lib.row), 'who issued it is in the record\'s hash')
  assert.deepEqual(lib.vc.issuer, { id: TEST_ISSUER.did, type: ['Profile'], name: 'Slatebox', url: 'https://slatebox.test' })
  // the achievement's creator (OB 3.0 Achievement.creator) is the issuer itself for a library course, never an author
  assert.deepEqual(lib.vc.credentialSubject.achievement.creator, lib.vc.issuer)
  assert.deepEqual(lib.record.issuedBy, { name: 'Slatebox', kind: 'library', library: true, verifiedBy: 'slatebox.test' })
  assert.deepEqual([lib.linked.searchParams.get('organizationId'), lib.linked.searchParams.get('organizationName')], ['10812745', null])
  assert.ok(lib.page.includes('AI 2010-2026 · issued by Slatebox · verified by slatebox.test'))
  assert.equal((await lib.t.credentials.ob2BadgeClass(lib.certificate.credential.id)).body.issuer, 'https://app.example/credentials/issuer/ob2')

  // a person's own course (a personal drive): issued by them, signed by the platform, never "Slatebox"
  const own = await earnedOn(personal)
  assert.deepEqual([own.row.issuer, own.row.issuedBy], ['Ana Lima', { kind: 'person' }])
  assert.deepEqual(own.vc.issuer, { id: TEST_ISSUER.did, type: ['Profile'], name: 'Ana Lima', description: ISSUED_ON })
  assert.match(ISSUED_ON, /^Issued on Slatebox\./)
  assert.deepEqual(own.vc.credentialSubject.achievement.creator, { id: `urn:slatebox:course:${own.t.projectId}:author`, type: ['Profile'], name: 'Ana Lima', description: ISSUED_ON })
  assert.equal(own.vc.proof.verificationMethod, `${TEST_ISSUER.did}#key-test`, 'signed by the hosting platform')
  assert.equal((await own.t.credentials.verifyCredential(own.vc)).ok, true)
  assert.deepEqual(schemaErrors(own.vc), [])
  assert.ok(!own.vc.issuer.url && !own.vc.issuer.email && !own.vc.issuer.image, 'none of the platform\'s own profile')
  assert.deepEqual(own.record.issuedBy, { name: 'Ana Lima', kind: 'person', library: false, verifiedBy: 'slatebox.test' })
  assert.deepEqual([own.linked.searchParams.get('organizationName'), own.linked.searchParams.get('organizationId')], ['Ana Lima', null])
  assert.ok(own.page.includes('AI 2010-2026 · issued by Ana Lima · verified by slatebox.test'))
  // its Open Badges 2.0 copy names the author too, never the platform's issuer profile
  const vcId = own.certificate.credential.id
  assert.equal((await own.t.credentials.ob2BadgeClass(vcId)).body.issuer, `https://app.example/credentials/${vcId}/ob2/issuer`)
  const ob2 = await own.t.credentials.ob2IssuerFor(vcId)
  assert.deepEqual([ob2.status, ob2.body.type, ob2.body.name, ob2.body.url, ob2.body.description], [200, 'Issuer', 'Ana Lima', `https://app.example/verify/${own.id}`, ISSUED_ON])
  assert.equal((await lib.t.credentials.ob2IssuerFor(lib.certificate.credential.id)).status, 404, 'a library course uses the platform\'s')

  // a team's course: issued by the team
  const team = await earnedOn()
  assert.deepEqual([team.row.issuer, team.row.issuedBy], ['Team One', { kind: 'team' }])
  assert.deepEqual([team.vc.issuer.name, team.vc.issuer.id, team.vc.credentialSubject.achievement.creator.id], ['Team One', TEST_ISSUER.did, 'urn:slatebox:team:t1'])
  assert.deepEqual([team.linked.searchParams.get('organizationName'), team.linked.searchParams.get('organizationId')], ['Team One', null])
})

test('a copied library course ("Start course") is its copier\'s: their name as issuer, never Slatebox\'s LinkedIn page', async () => {
  const copy = await earnedOn(async (t) => {
    await personal(t)
    // the built-in course is in the library, and the copy's slates remember where they came from
    await t.libraryItems.insertOne({ _id: LIBRARY_ITEM, kind: 'course', origin: 'builtin', status: 'published' })
    for (const id of ['les', 'chk']) await t.w.slates.updateOne({ _id: id }, { $set: { libraryOrigin: { itemId: LIBRARY_ITEM, version: 1, kind: 'course', title: 'AI from 2010 to 2026', authorName: 'Slatebox' } } })
    // and an editor writing the flag into the course record changes nothing: only the drive's own field counts
    const drive = await t.w.projects.findOne({ _id: t.projectId })
    await t.w.projects.updateOne({ _id: t.projectId }, { $set: { course: { ...drive.course, libraryCourse: { itemId: LIBRARY_ITEM } } } })
  })
  assert.deepEqual([copy.row.issuer, copy.row.issuedBy], ['Ana Lima', { kind: 'person' }])
  assert.equal(copy.vc.issuer.name, 'Ana Lima')
  assert.equal(copy.record.issuedBy.library, false)
  assert.deepEqual([copy.linked.searchParams.get('organizationName'), copy.linked.searchParams.get('organizationId')], ['Ana Lima', null])
  assert.ok(copy.page.includes('issued by Ana Lima'))
  // the flag naming an item that is not the built-in one (or no item at all) is not a library course either
  const forged = await earnedOn(async (t) => {
    await personal(t)
    await t.libraryItems.insertOne({ _id: LIBRARY_ITEM, kind: 'course', origin: 'user', status: 'published' })
    await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: LIBRARY_ITEM } } })
  })
  assert.deepEqual([forged.row.issuer, forged.record.issuedBy.library, forged.linked.searchParams.get('organizationId')], ['Ana Lima', false, null])
  const unknown = await earnedOn(async (t) => {
    await personal(t)
    await t.libraryItems.insertOne({ _id: 'builtin-course-mine', kind: 'course', origin: 'builtin', status: 'published' })
    await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: 'builtin-course-mine' } } })
  })
  assert.equal(unknown.row.issuer, 'Ana Lima')
})

test('an author with no name yet (an email-only sign-up) issues as "Course author", never refused as "A Slatebox user"', async () => {
  // catalog team walk 2026-12-05: copying a library course was refused for an account without a name ("The issuer
  // can't be slatebox"), since its shown name "A Slatebox user" says Slatebox
  const got = await earnedOn(async (t) => { await personal(t); await t.w.users.updateOne({ _id: 'ana' }, { $set: { profile: { firstName: '', lastName: '' } } }) })
  assert.deepEqual([got.row.issuer, got.row.issuedBy], ['Course author', { kind: 'person' }])
  assert.equal(got.vc.issuer.name, 'Course author')
  assert.ok(got.page.includes('issued by Course author'))
  // a person who names themselves Slatebox is still refused (the spoofing test below)
})

test('spoofing: a course titled "Slatebox", or a team or person named like it, is never issued as Slatebox', async () => {
  // public courses u09 (badge and issuer rules): such a course earns no certificate at all, so nothing names Slatebox
  // (scripts/learn-credentials-issuer.test.mjs has the refusals in full)
  const refusedOn = async (change) => {
    const t = await world()
    await change(t)
    await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
    await t.read(t.person('hal'))
    const after = await t.submit(t.person('hal'), 2)
    return { after, rows: t.certCollection.docs() }
  }
  // the course and its badge titled "Slatebox"
  const titled = await refusedOn(async (t) => { await personal(t); await retitle('Slatebox')(t) })
  assert.deepEqual([titled.after.credential, titled.rows.length], [null, 0])
  // a team named "Slatebox" (any spelling)
  for (const name of ['Slatebox', 'SLATEBOX Inc.', 'Slate box', 'slatebox.com']) {
    const team = await refusedOn(async (t) => { t.teams.t1 = name })
    assert.deepEqual([team.after.credential, team.rows.length], [null, 0], name)
  }
  // a person who named themselves "Slatebox"
  const person = await refusedOn(async (t) => { await personal(t); await t.w.users.updateOne({ _id: 'ana' }, { $set: { profile: { firstName: 'Slatebox', lastName: '' } } }) })
  assert.deepEqual([person.after.credential, person.rows.length], [null, 0])
  // the name marker stays for a name that reached a certificate before these rules (an older record)
  assert.equal(authorIssuerName('Slatebox'), 'Slatebox (independent author)')
  assert.equal(authorIssuerName('Team One'), 'Team One')
})

test('a student under 13 (or of unknown age) is named by initials only: on /verify, in the record, its JSON and the PDF', async () => {
  for (const [ageBand, shown] of [['under13', 'H. R.'], ['unknown', 'H. R.'], [undefined, 'H. R.'], ['13-17', 'Hal Ross']]) {
    const got = await earnedOn(async (t) => {
      await t.w.users.updateOne({ _id: 'hal' }, { $set: { profile: { firstName: 'Hal', lastName: 'Ross' }, classroom: { student: true, source: 'clever', ...(ageBand && { ageBand }) } } })
    })
    const label = String(ageBand)
    // the hash-chain record itself keeps the initials (and its hash covers them)
    assert.equal(got.row.learner.name, shown, label)
    assert.equal(got.row.entryHash, recordHash(got.row), label)
    assert.deepEqual(got.record.learner, { name: shown }, label)
    assert.ok(got.page.includes(`${shown} earned AI 2010-2026 basics`), label)
    if (shown !== 'Hal Ross') {
      assert.ok(!got.page.includes('Hal') && !JSON.stringify(got.record).includes('Hal'), label)
      assert.equal(got.certificate.credential, null, 'no signed credential under 13')
    }
    // the PDF a team keeps as evidence (from the record)
    const pdf = pageText(await certificatePdf(got.t.learn.certificates.view(got.row)))
    assert.ok(pdf.includes(pdfText(shown)), label)
    if (shown !== 'Hal Ross') assert.ok(!pdf.includes(pdfText('Hal')), label)
  }
  // a certificate issued before (full name in the record): /verify shows the initials once the account says under 13
  const before = await earnedOn(async (t) => { await t.w.users.updateOne({ _id: 'hal' }, { $set: { profile: { firstName: 'Hal', lastName: 'Ross' } } }) })
  assert.equal(before.row.learner.name, 'Hal Ross')
  await before.t.w.users.updateOne({ _id: 'hal' }, { $set: { classroom: { student: true, source: 'clever', ageBand: 'under13' } } })
  const again = await routesFor(before.t)('/verify/:id', { id: before.id })
  assert.ok(again.body.includes('H. R. earned AI 2010-2026 basics') && !again.body.includes('Hal Ross'))
  assert.equal((await routesFor(before.t)('/verify/:id.json', { id: before.id })).body.learner.name, 'H. R.')
  assert.deepEqual([initialsOf({ profile: { firstName: ' émile', lastName: 'zola' } }), initialsOf({ profile: {} })], ['É. Z.', 'A learner'])
})
