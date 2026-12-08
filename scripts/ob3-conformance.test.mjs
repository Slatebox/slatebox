// Open Badges 3.0 conformance (docs/courses.md "Badge standards", docs/credentials-signing.md): a credential issued
// the way a course issues it today, with the badge-standards fields a course sets (alignment, the sources it was
// adapted from, language, a 12-month expiry), is checked as the 1EdTech OB 3.0 spec's verification section (9.1, 9.3)
// does: the vendored 1EdTech JSON schema it names in credentialSchema, the recipient's hashed email, the dates, the
// revocation entry and its signed status list, and the eddsa-rdfc-2022 proof against the public key in the issuer's
// DID document (what /.well-known/did.json serves). Offline: the test key is made here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import Ajv2019 from 'ajv/dist/2019.js'
import addFormats from 'ajv-formats'
import { routesFor, TEST_ISSUER, world } from './learn-test-world.mjs'
import { checkProof, OB_V3, OB_V3_EXTENSIONS, VC_V2 } from '../web/app/server/credentials/proofs.mjs'
import { OB3_SCHEMA } from '../web/app/server/credentials/core.mjs'
import { cleanCourse } from '../web/app/imports/api/common/learn/course-model.mjs'
import { attributionText, cleanAlignment, cleanBasedOn, cleanLanguage, KNOWN_FRAMEWORKS } from '../web/app/imports/api/common/learn/badge-standards.mjs'
import { LIBRARY_COURSE_BADGES } from '../web/app/imports/api/common/learn/library-courses/badges.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { cleanOutline } from '../web/app/imports/api/common/learn/course-build.mjs'
import { checkBadge } from '../web/app/imports/api/common/learn/course-policy.mjs'
import { addMonths } from '../web/app/server/learn/certificates.mjs'

const schema = JSON.parse(readFileSync(new URL('./fixtures/ob3/ob_v3p0_achievementcredential_schema.json', import.meta.url), 'utf8'))
const ajv = new Ajv2019({ strict: false, allErrors: true })
addFormats(ajv)
const validateOb3 = ajv.compile(schema)
const schemaErrors = (credential) => (validateOb3(credential) ? [] : validateOb3.errors.map((e) => `${e.instancePath} ${e.message}`))

const ALIGNMENT = [
  { targetFramework: 'OWASP Top 10:2021', targetCode: 'A03:2021', targetName: 'Injection', targetUrl: 'https://owasp.org/Top10/A03_2021-Injection/' },
  { targetFramework: 'EU AI Act (Regulation (EU) 2024/1689)', targetCode: 'Article 4', targetName: 'AI literacy', targetUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj', targetType: 'ext:LegalProvision' },
]
const BASED_ON = [{ title: 'OWASP Top 10:2021', author: 'OWASP Foundation', url: 'https://owasp.org/Top10/', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' }]

// ana's course with the badge standards set (through cleanCourse, as learn.setCourse keeps it); hal earns it.
async function issued({ badge = {}, language = 'en', recertMonths = 12, library = null } = {}) {
  const t = await world()
  const drive = await t.w.projects.findOne({ _id: t.projectId })
  const course = cleanCourse({ ...drive.course, language, recertMonths, badge: { ...drive.course.badge, criteria: 'Read the lesson and score at least 50% on the AlexNet check. Taken again every 12 months.', alignment: ALIGNMENT, basedOn: BASED_ON, ...badge } }, drive.course)
  await t.w.projects.updateOne({ _id: t.projectId }, { $set: { course: { ...drive.course, ...course, version: drive.course.version, contentHash: drive.course.contentHash } } })
  if (library) {
    await t.libraryItems.insertOne({ _id: library, kind: 'course', origin: 'builtin', status: 'published' })
    await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: library } } })
  }
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
  await t.read(t.person('hal'))
  const after = await t.submit(t.person('hal'), 2)
  const id = after.credential?.certificateId
  const { certificate } = id ? await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id }) : { certificate: null }
  return { t, id, after, certificate, vc: certificate?.credentialJson }
}

test('a freshly issued credential conforms: the OB 3.0 JSON schema it names, its contexts, required and recommended fields', async () => {
  const { vc, certificate, t } = await issued()
  assert.ok(vc, 'a signed credential was issued')
  // 9.1: credentialSchema names the 1EdTech schema with 1EdTechJsonSchemaValidator2019, and the credential conforms
  assert.deepEqual(vc.credentialSchema, [OB3_SCHEMA])
  assert.equal(OB3_SCHEMA.id, 'https://purl.imsglobal.org/spec/ob/v3p0/schema/json/ob_v3p0_achievementcredential_schema.json')
  assert.equal(OB3_SCHEMA.type, '1EdTechJsonSchemaValidator2019')
  assert.deepEqual(schemaErrors(vc), [])
  // B.1.2: the VC 2.0 context first, OB 3.0.3 second (then the 1EdTech extensions context that defines the schema type)
  assert.deepEqual(vc['@context'], [VC_V2, OB_V3, OB_V3_EXTENSIONS])
  assert.equal(OB_V3, 'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json')
  assert.deepEqual(vc.type, ['VerifiableCredential', 'OpenBadgeCredential'])
  // the issuer profile: the DID that signs it, named as the course's author (a team's course here)
  assert.deepEqual([vc.issuer.id, vc.issuer.type, vc.issuer.name], [TEST_ISSUER.did, ['Profile'], 'Team One'])
  assert.deepEqual(vc.credentialSubject.achievement.creator.name, 'Team One')
  // the achievement: id, name, description, criteria, image, type, creator, alignment, language, result descriptions
  const a = vc.credentialSubject.achievement
  for (const field of ['id', 'name', 'description', 'criteria', 'image', 'achievementType', 'creator', 'alignment', 'inLanguage', 'resultDescription']) assert.ok(a[field], `achievement.${field}`)
  assert.match(a.criteria.narrative, /50% on the AlexNet check/)
  assert.equal(a.achievementType, 'CertificateOfCompletion', 'a completion certificate, never a professional Certification')
  assert.equal(a.inLanguage, 'en')
  assert.deepEqual(a.alignment, ALIGNMENT.map((entry) => ({ type: ['Alignment'], ...entry })))
  assert.deepEqual(a.resultDescription, [{ id: `urn:slatebox:course:${t.projectId}:check:check`, type: ['ResultDescription'], name: 'AlexNet check', resultType: 'Percent', valueMin: '0', valueMax: '100', requiredValue: '50' }])
  // the learner's result on each check, as the evidence's narrative also says, with its status (OB 3.0 ResultStatus: the
  // implementation guide recommends it, so a passed check is never read apart from its percent; feat/meaningful-badges)
  assert.deepEqual(vc.credentialSubject.result, [{ type: ['Result'], resultDescription: a.resultDescription[0].id, value: '100', status: 'Completed' }])
  assert.match(vc.evidence[0].narrative, /Checks: AlexNet check 100%/)
  assert.equal(vc.evidence[0].id, certificate.verifyUrl)
  // attribution for the source it was adapted from, and that its authors do not issue or endorse the badge
  assert.ok(a.description.includes('Adapted from OWASP Top 10:2021 (OWASP Foundation), CC BY-SA 4.0, https://owasp.org/Top10/.'))
  assert.match(a.description, /do not issue or endorse this badge/)
  // how a wallet lists it: a description and the badge picture at an address
  assert.equal(vc.image.id, `${certificate.verifyUrl}/badge.png`)
  assert.ok(vc.description)
})

test('9.3 recipient: the hashed email identity verifies with its salt; the name is shown as given; no unproven DID', async () => {
  const { vc } = await issued()
  const subject = vc.credentialSubject
  assert.equal(subject.id, undefined)
  const email = subject.identifier.find((entry) => entry.identityType === 'emailAddress')
  assert.equal(email.hashed, true)
  assert.match(email.identityHash, /^sha256\$[0-9a-f]{64}$/)
  assert.equal(email.identityHash, 'sha256$' + createHash('sha256').update('hal@example.com' + email.salt, 'utf8').digest('hex'))
  assert.notEqual(email.identityHash, 'sha256$' + createHash('sha256').update('someone@example.com' + email.salt, 'utf8').digest('hex'))
  assert.deepEqual(subject.identifier.find((entry) => entry.identityType === 'name'), { type: 'IdentityObject', identityHash: 'Hal', identityType: 'name', hashed: false })
})

test('dates: validFrom, awardedDate, and validUntil 12 months on for a course taken again every year', async () => {
  const { vc, certificate } = await issued()
  assert.match(vc.validFrom, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
  assert.equal(vc.awardedDate, vc.validFrom)
  assert.equal(vc.validUntil, addMonths(vc.validFrom, 12).toISOString().replace(/\.\d{3}Z$/, 'Z'))
  assert.equal(vc.validUntil.slice(0, 10), '2027-12-03')
  assert.equal(certificate.expiresAt.replace(/\.\d{3}Z$/, 'Z'), vc.validUntil)
  // the LinkedIn link carries the expiry with the issue date, the certificate's address and id
  const linked = new URL(certificate.linkedInUrl)
  assert.deepEqual(['issueYear', 'issueMonth', 'expirationYear', 'expirationMonth', 'certId'].map((key) => linked.searchParams.get(key)), ['2026', '12', '2027', '12', certificate.certificateId])
  assert.equal(linked.searchParams.get('certUrl'), certificate.verifyUrl)
  // a course that never lapses has no validUntil
  const once = await issued({ recertMonths: 0 })
  assert.equal(once.vc.validUntil, undefined)
})

test('proof and status: eddsa-rdfc-2022 verifies against the key in the DID document; the status entry reads a signed list', async () => {
  const { vc, t } = await issued()
  const did = t.credentials.didDocument()
  // what /.well-known/did.json serves: the DID, Multikey verification methods, allowed to assert
  assert.deepEqual(did['@context'], ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'])
  assert.equal(did.id, TEST_ISSUER.did)
  assert.equal(vc.proof.type, 'DataIntegrityProof')
  assert.equal(vc.proof.cryptosuite, 'eddsa-rdfc-2022')
  assert.equal(vc.proof.proofPurpose, 'assertionMethod')
  assert.ok(did.assertionMethod.includes(vc.proof.verificationMethod))
  const method = did.verificationMethod.find((entry) => entry.id === vc.proof.verificationMethod)
  assert.equal(method.type, 'Multikey')
  assert.match(method.publicKeyMultibase, /^z6Mk/)
  // checked with nothing but the DID document's public key
  const publicKeys = did.verificationMethod.map((entry) => ({ id: entry.id.split('#').pop(), publicKeyMultibase: entry.publicKeyMultibase }))
  assert.deepEqual(await checkProof(vc, { did: did.id, publicKeys }), { verified: true })
  // a changed alignment or result breaks it
  const changed = structuredClone(vc)
  changed.credentialSubject.result[0].value = '40'
  assert.equal((await checkProof(changed, { did: did.id, publicKeys })).verified, false)
  const realigned = structuredClone(vc)
  realigned.credentialSubject.achievement.alignment[0].targetCode = 'A01:2021'
  assert.equal((await checkProof(realigned, { did: did.id, publicKeys })).verified, false)
  // revocation: a BitstringStatusListEntry whose list is a signed credential of this issuer, with the bit clear
  assert.equal(vc.credentialStatus.type, 'BitstringStatusListEntry')
  assert.equal(vc.credentialStatus.statusPurpose, 'revocation')
  const listId = vc.credentialStatus.statusListCredential.split('/').pop()
  const list = await t.credentials.statusListCredential(listId)
  assert.equal(await t.credentials.checkStatusList(list, Number(vc.credentialStatus.statusListIndex)), false)
  const check = await t.credentials.verifyCredential(vc)
  assert.deepEqual([check.ok, check.problems], [true, []])
  assert.deepEqual(check.summary.achievement.alignment.map((entry) => entry.targetCode), ['A03:2021', 'Article 4'])
  assert.deepEqual(check.summary.results, [{ name: 'AlexNet check', value: '100', status: 'Completed' }])
})

test('/verify shows the issuer, the achievement, its criteria, alignment, sources and evidence', async () => {
  const { t, id } = await issued()
  const page = (await routesFor(t)('/verify/:id', { id })).body
  for (const words of ['issued by Team One', 'What it takes', 'AlexNet check', 'Aligned to', 'OWASP Top 10:2021 A03:2021: Injection', 'EU AI Act (Regulation (EU) 2024/1689) Article 4: AI literacy', 'Based on', 'CC BY-SA 4.0', 'Their authors do not issue or endorse this badge', 'Score', 'Valid until']) assert.ok(page.includes(words), words)
  assert.ok(page.includes('href="https://owasp.org/Top10/A03_2021-Injection/"'))
  // the OB 2.0 copy carries the alignment too
  const row = t.certCollection.docs()[0]
  const ob2 = await t.credentials.ob2BadgeClass(row.credential.id)
  assert.deepEqual(ob2.body.alignment.map((entry) => entry.targetCode), ['A03:2021', 'Article 4'])
})

test('a library course takes its badge standards from beside its entry: Security awareness aligns to NIST and names its sources', async () => {
  const { vc } = await issued({ badge: { alignment: undefined, basedOn: undefined }, language: null, library: 'builtin-course-security-awareness' })
  assert.deepEqual(schemaErrors(vc), [])
  const a = vc.credentialSubject.achievement
  assert.deepEqual(a.alignment.map((entry) => entry.targetCode), ['AT-2', 'PR.AT-01'])
  assert.equal(a.inLanguage, 'en-US')
  assert.match(a.description, /Adapted from NIST SP 800-63B/)
  assert.match(a.description, /Open Government Licence v3\.0/)
  assert.deepEqual(a.creator, vc.issuer, 'Slatebox wrote its library course')
  // every library entry's standards are well formed, and every library course has one
  for (const entry of LIBRARY_COURSES) assert.ok(LIBRARY_COURSE_BADGES[entry.slug], entry.slug)
  for (const [slug, standards] of Object.entries(LIBRARY_COURSE_BADGES)) {
    assert.deepEqual(cleanAlignment(standards.alignment), [...(standards.alignment || [])].map((entry) => ({ ...entry })), slug)
    assert.deepEqual(cleanBasedOn(standards.basedOn), [...(standards.basedOn || [])].map((entry) => ({ ...entry })), slug)
    assert.equal(cleanLanguage(standards.language), standards.language)
  }
})

test('the course spec keeps the badge standards and refuses malformed ones; the agent outline keeps only well-formed ones', () => {
  const base = { title: 'Secure coding basics', path: [], badge: { name: 'Secure coding basics', alignment: ALIGNMENT, basedOn: BASED_ON }, language: 'en-US', recertMonths: 12 }
  const kept = cleanCourse(base)
  assert.deepEqual(kept.badge.alignment, ALIGNMENT)
  assert.deepEqual(kept.badge.basedOn, BASED_ON)
  assert.equal(kept.language, 'en-US')
  assert.equal(kept.recertMonths, 12)
  // a later save without the fields keeps the record's own language; badge fields go with the badge sent
  assert.equal(cleanCourse({ title: 'Secure coding basics' }, kept).language, 'en-US')
  assert.throws(() => cleanCourse({ ...base, badge: { name: 'x', alignment: [{ targetName: 'Bad', targetUrl: 'javascript:alert(1)' }] } }), /targetUrl/)
  assert.throws(() => cleanCourse({ ...base, badge: { name: 'x', alignment: [{ targetName: 'Bad', targetUrl: 'https://example.com', targetType: 'Skill' }] } }), /targetType/)
  assert.throws(() => cleanCourse({ ...base, badge: { name: 'x', basedOn: [{ title: 'NIST SP 800-50', url: 'https://csrc.nist.gov' }] } }), /license/)
  assert.throws(() => cleanCourse({ ...base, language: 'English' }), /BCP 47/)
  assert.throws(() => cleanCourse({ ...base, badge: { name: 'x', alignment: Array.from({ length: 11 }, () => ALIGNMENT[0]) } }), /at most 10/)
  // the agent's outline: well-formed entries kept, a stray one dropped without stopping the build
  const outline = cleanOutline({ title: 'Secure coding basics', language: 'en', recertMonths: 12, badge: { name: 'Secure coding basics', alignment: [ALIGNMENT[0], { targetName: 'no address' }], basedOn: BASED_ON }, modules: [{ title: 'One', steps: [{ kind: 'read', title: 'Injection' }] }] })
  assert.deepEqual(outline.badge.alignment, undefined, 'an outline with one bad alignment keeps none of that list')
  assert.deepEqual(outline.badge.basedOn, BASED_ON)
  assert.deepEqual([outline.language, outline.recertMonths], ['en', 12])
  assert.deepEqual(cleanOutline({ title: 'T', badge: { alignment: [ALIGNMENT[0]] }, modules: [{ steps: [{ kind: 'read', title: 'A' }] }] }).badge.alignment, [ALIGNMENT[0]])
  // known frameworks are hints for authors and the builder, each with a name
  assert.ok(KNOWN_FRAMEWORKS.every((entry) => entry.targetFramework && entry.host))
  assert.equal(attributionText([]), '')
})

test('no badge text implies a third party certified it: criteria claiming one refuse the certificate', async () => {
  assert.deepEqual(checkBadge({ title: 'Secure coding basics', badgeName: 'Secure coding basics', issuer: 'Ana Lima', criteria: 'Officially accredited by OWASP.' }).problems.map((p) => [p.code, p.field]), [['reserved_word', 'criteria'], ['reserved_word', 'criteria']])
  assert.equal(checkBadge({ title: 'Secure coding basics', badgeName: 'Secure coding basics', issuer: 'Ana Lima', criteria: 'Finish the course in Slatebox and pass each check.' }).ok, true)
  const held = await issued({ badge: { criteria: 'Certified by the OWASP Foundation.' } })
  assert.equal(held.id, undefined)
  assert.equal(held.after.credential, null)
})
