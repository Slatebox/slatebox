// The badge and issuer rules for course certificates (public courses u09): only a Slatebox library course is issued by
// Slatebox; any other course names its author or team, verified by the server that signs it, and its title, badge and
// issuer may not claim an authority it does not have (course-policy.mjs checkBadge). Minting one that does is refused,
// and so is publishing it. A badge that is not the course title (or a short form of it) is issued under the title.
// The certificate is shareable outside Slatebox: /verify/<id> (with post links and a link preview), the address, and
// the signed Open Badges 3.0 credential to download.
// Run: node --test scripts/learn-credentials-issuer.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routesFor, TEST_ISSUER, world } from './learn-test-world.mjs'
import { pdfWords } from './certificate-pdf-read.mjs'
import { certificatePdf, certificateSvg } from '../web/app/server/learn/certificate-render.mjs'
import { verifiedByOf } from '../web/app/server/learn/certificate-look.mjs'
import { CERTIFICATE_POLICY, ISSUED_ON, credentialInput, heldOf, issuedOnNote, platformIssuerName, policyHeldMessage, registeredLabel, verifiedOrgName } from '../web/app/server/learn/certificates.mjs'
import { endCard } from '../web/app/imports/api/common/learn/course-cards.mjs'
import { claimAction } from '../web/app/imports/api/common/learn/course-play.mjs'
import { shareLinks } from '../web/app/server/attestations/verify-page.mjs'

const LIBRARY_ITEM = 'builtin-course-ai-2010-2026'
const personal = async (t) => { await t.w.projects.updateOne({ _id: t.projectId }, { $set: { orgId: null } }) }
const library = async (t) => {
  await t.libraryItems.insertOne({ _id: LIBRARY_ITEM, kind: 'course', origin: 'builtin', status: 'published' })
  await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: LIBRARY_ITEM } } })
}
// the course record as only the server writes it (after it was published): a new title and badge name
const retitle = (title, badgeName = title) => async (t) => {
  const drive = await t.w.projects.findOne({ _id: t.projectId })
  await t.w.projects.updateOne({ _id: t.projectId }, { $set: { course: { ...drive.course, title, badge: { ...drive.course.badge, name: badgeName } } } })
}
// the team renamed after the course was published (and the sign-in domains it verified)
const team = (name, domains = []) => async (t) => { t.teams.t1 = name; t.teamDomains.t1 = domains }
const named = (firstName, lastName = '') => async (t) => {
  await personal(t)
  await t.w.users.updateOne({ _id: 'ana' }, { $set: { profile: { firstName, lastName } } })
}

// hal takes the course and finishes it: → what the toast got, and certify's own answer for the same steps
async function finish(change = async () => {}, options = {}) {
  const t = await world(options)
  await change(t)
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
  await t.read(t.person('hal'))
  const after = await t.submit(t.person('hal'), 2)
  const drive = await t.w.projects.findOne({ _id: t.projectId })
  const learner = { userId: 'hal', guestId: null, key: 'user:hal' }
  const doc = await t.learn.progress.get(t.projectId, learner)
  const direct = await t.learn.certificates.certify({ drive, course: drive.course, learner, steps: doc.steps })
  return { t, after, direct, rows: t.certCollection.docs() }
}

async function refused(change, options, label) {
  const { after, direct, rows, t } = await finish(change, options)
  assert.equal(after.credential, null, `${label}: no certificate`)
  assert.equal(direct.refused, CERTIFICATE_POLICY, label)
  assert.match(direct.message, /^This course's certificate can't be issued until its author changes it: /, label)
  assert.ok(direct.problems.length > 0, label)
  assert.equal(rows.length, 0, `${label}: nothing recorded`)
  assert.equal(t.issued.length, 0, `${label}: no activity entry`)
  assert.equal(await t.vcCollections.credentials.find({}).toArray().then((docs) => docs.length), 0, `${label}: nothing signed`)
  return direct
}

test('minting with a forbidden issuer is refused: Slatebox, reserved words, or a brand the team has not verified', async () => {
  // a team named like Slatebox (any spelling), an authority, or a brand
  for (const name of ['Slatebox', 'SLATEBOX Inc.', 'Slate box', 'slatebox.com', 'S1atebox Academy', 'Official trainers', 'Accredited Learning Co', 'Google', 'Harvard extension', 'NASA outreach']) {
    const out = await refused(team(name), {}, name)
    assert.ok(out.problems.some((problem) => problem.field === 'issuer'), name)
  }
  // a person who named themselves so (a personal project names its owner)
  for (const [first, last] of [['Slatebox', ''], ['Official', 'Ana'], ['Microsoft', 'Trainer']]) {
    const out = await refused(named(first, last), {}, `${first} ${last}`)
    assert.deepEqual(out.problems.map((problem) => problem.field), ['issuer'])
  }
})

test('the learner is told why no certificate came: progress.certificateHeld on learn.progress, and the finale says it', async () => {
  const { t } = await finish(retitle('Official guide to budgets', 'Budgets'))
  const shown = await t.run(t.person('hal'), 'learn.progress', { projectId: t.projectId })
  assert.equal(shown.progress.complete, true)
  assert.equal(shown.progress.credential, null)
  assert.equal(shown.progress.certificateHeld.code, CERTIFICATE_POLICY)
  assert.match(shown.progress.certificateHeld.message, /^This course's certificate can't be issued until its author changes it: /)
  // the end card says the server's reason, never that the badge is earned
  const card = endCard({ progress: shown.progress })
  assert.deepEqual([card.state, card.earned, card.line], ['waiting', false, shown.progress.certificateHeld.message])
  assert.equal(claimAction({ progress: shown.progress }), null)
  // a course the rules accept carries no held reason
  const fine = await finish(personal)
  const ok = await fine.t.run(fine.t.person('hal'), 'learn.progress', { projectId: fine.t.projectId })
  assert.equal(ok.progress.certificateHeld, undefined)
  assert.ok(ok.progress.credential.verifyUrl)
})

test('heldOf: a refusal becomes { code, message }; a guest\'s refusal and a non-refusal carry none', () => {
  assert.deepEqual(heldOf({ refused: CERTIFICATE_POLICY, message: 'x' }), { held: { code: CERTIFICATE_POLICY, message: 'x' } })
  assert.deepEqual(heldOf({ refused: 'registration_required', message: 'Create an account' }), {})
  assert.deepEqual(heldOf({ certificate: {} }), {})
  assert.deepEqual(heldOf(null), {})
  assert.equal(heldOf({ refused: 'agent_attempt', message: 'y'.repeat(900) }).held.message.length, 400)
  assert.match(policyHeldMessage({ problems: [{ message: 'Badge names may not say official.' }] }), /author changes it: Badge names may not say official\.$/)
  assert.match(policyHeldMessage({ problems: [] }), /certificate rules/)
})

test('minting with a forbidden title or badge is refused', async () => {
  for (const [title, badge] of [['Slatebox certified analyst', 'Slatebox certified analyst'], ['Official guide to budgets', 'Budgets'], ['Accredited first aid', 'First aid'], ['Budgets certified by experts', 'Budgets']]) {
    const out = await refused(retitle(title, badge), {}, title)
    assert.ok(out.problems.some((problem) => problem.field === 'title'), title)
  }
  // a fine title with a badge that claims an authority or a brand the course is not about
  for (const badge of ['Budgets official', 'Budgets by Google', 'Budgets accredited']) {
    const out = await refused(retitle('Budgets for teams', badge), {}, badge)
    assert.deepEqual(out.problems.map((problem) => problem.field), ['badgeName'], badge)
  }
})

test('the author or team is the issuer, verified by the server; LinkedIn names the author; a course about a brand is fine', async () => {
  const own = await finish(personal)
  assert.equal(own.after.credential.issuedNow, true)
  const id = own.after.credential.certificateId
  const record = (await routesFor(own.t)('/verify/:id.json', { id })).body
  assert.deepEqual(record.issuedBy, { name: 'Ana Lima', kind: 'person', library: false, verifiedBy: 'slatebox.test' })
  const linked = new URL(record.linkedInUrl)
  assert.deepEqual([linked.searchParams.get('organizationName'), linked.searchParams.get('organizationId'), linked.searchParams.get('name')], ['Ana Lima', null, 'AI 2010-2026 basics'])
  const { certificate } = await own.t.run(own.t.person('hal'), 'learn.getCertificate', { certificateId: id })
  assert.equal(certificate.credentialJson.issuer.name, 'Ana Lima')
  assert.equal(certificate.credentialJson.issuer.id, TEST_ISSUER.did, 'signed by the hosting server')
  // a course about a brand may name it in its title and badge: the issuer is still its author
  const about = await finish(retitle('AWS basics for teams', 'AWS basics'))
  assert.equal(about.after.credential.issuedNow, true)
  assert.deepEqual([about.rows[0].badge.name, about.rows[0].issuer], ['AWS basics', 'Team One'])
})

test('a team named like a brand issues as itself only with that brand\'s domain verified for its sign-in', async () => {
  assert.equal(verifiedOrgName('Google Cloud team', ['google.com']), 'Google Cloud team')
  assert.equal(verifiedOrgName('Google Cloud team', ['acme.com']), null)
  assert.equal(verifiedOrgName('Google and Microsoft', ['google.com']), null, 'every brand it names')
  assert.equal(verifiedOrgName('Slatebox', ['slatebox.com']), null, 'Slatebox is never a brand a team verifies')
  // only the label the domain's owner registered: whoever owns acme.com can verify google.acme.com
  assert.equal(verifiedOrgName('Google Cloud team', ['google.acme.com']), null, 'a subdomain names its owner, not the brand')
  assert.equal(verifiedOrgName('Google Cloud team', ['com.google.acme.io']), null)
  assert.equal(verifiedOrgName('Google Cloud team', ['cloud.google.com']), 'Google Cloud team', 'a subdomain of the brand\'s own domain')
  assert.equal(verifiedOrgName('Oxford study group', ['oxford.ac.uk']), 'Oxford study group', 'a country registry\'s second level')
  assert.equal(verifiedOrgName('Google Cloud team', ['google.lol']), null, 'a look-alike on a new top-level domain anyone can register')
  assert.equal(verifiedOrgName('Google Cloud team', ['google.xyz', 'acme.com']), null)
  assert.equal(verifiedOrgName('Google Cloud team', ['google.de']), 'Google Cloud team', 'a country domain')
  assert.deepEqual(['google.com', 'cloud.google.com', 'google.co.uk', 'google.acme.com', 'localhost', 'google.co'].map(registeredLabel), ['google', 'google', 'google', 'acme', null, 'google'])
  const ok = await finish(team('Google Cloud team', ['google.com']))
  assert.equal(ok.after.credential.issuedNow, true)
  assert.equal(ok.rows[0].issuer, 'Google Cloud team')
  await refused(team('Google Cloud team', ['acme.com']), {}, 'unverified brand team')
  await refused(team('Google Cloud team', ['google.acme.com']), {}, 'brand only as a subdomain label')
  // Slatebox stays refused whatever domain the team verified
  await refused(team('Slatebox', ['slatebox.com']), {}, 'Slatebox team')
})

test('a badge that is not the course title or a short form of it is issued under the course title', async () => {
  const got = await finish(retitle('Budgets for teams', 'Money wizard'))
  assert.equal(got.after.credential.issuedNow, true)
  assert.equal(got.rows[0].badge.name, 'Budgets for teams')
  const record = (await routesFor(got.t)('/verify/:id.json', { id: got.rows[0]._id })).body
  assert.equal(new URL(record.linkedInUrl).searchParams.get('name'), 'Budgets for teams')
  // a short form is kept
  const short = await finish(retitle('Budgets for teams', 'Budgets'))
  assert.equal(short.rows[0].badge.name, 'Budgets')
  // what the learner is promised before finishing is the badge the certificate carries; the author still sees what they typed
  const t = await world({ teams: { t1: 'Team One' } })
  await t.run(t.person('ana'), 'learn.setCourse', { projectId: t.projectId, course: { title: 'Budgets for teams', badge: { name: 'Money wizard' } } })
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
  const shown = await t.run(t.person('hal'), 'learn.progress', { projectId: t.projectId })
  assert.equal(shown.course.badge.name, 'Budgets for teams')
  assert.equal(shown.course.badgeTypedName, 'Money wizard')
  const kept = await t.run(t.person('ana'), 'learn.setCourse', { projectId: t.projectId, course: { title: 'Budgets for teams', badge: { name: 'Budgets' } } })
  assert.deepEqual([kept.course.badge.name, kept.course.badgeTypedName], ['Budgets', null])
})

test('a Slatebox library course is still Slatebox\'s: the rules are for authors\' courses', async () => {
  const lib = await finish(async (t) => { await library(t); await retitle('Slatebox basics', 'Slatebox basics')(t) })
  assert.equal(lib.after.credential.issuedNow, true)
  assert.deepEqual([lib.rows[0].issuer, lib.rows[0].issuedBy, lib.rows[0].badge.name], ['Slatebox', { kind: 'library' }, 'Slatebox basics'])
  // the same words on a copy (no library flag) are refused
  await refused(async (t) => { await personal(t); await retitle('Slatebox basics', 'Slatebox basics')(t) }, {}, 'copy named Slatebox')
})

test('publishing a course that claims an authority is refused (409 certificate_policy); setCourse says why first', async () => {
  const t = await world({ teams: { t1: 'Team One' } })
  const ana = t.person('ana')
  const set = await t.run(ana, 'learn.setCourse', { projectId: t.projectId, course: { title: 'Official budgets course', badge: { name: 'Budgets' } } })
  const policy = set.problems.filter((problem) => problem.code === 'certificate_policy')
  assert.deepEqual(policy.map((problem) => [problem.rule, problem.field]), [['reserved_word', 'title']])
  // publishing's refusal lists its problems in the same shape setCourse does
  await assert.rejects(t.run(ana, 'learn.publishCourse', { projectId: t.projectId }), (error) => {
    assert.deepEqual(error.details.problems.map((problem) => [problem.code, problem.rule, problem.field]), [['certificate_policy', 'reserved_word', 'title']])
    return true
  })
  const built = (await import('../web/app/server/actions/registry.mjs'))
  assert.ok(built)
  await assert.rejects(t.run(ana, 'learn.publishCourse', { projectId: t.projectId }), (error) => {
    assert.equal(error.status, 409)
    assert.equal(error.code, 'certificate_policy')
    assert.match(error.message, /The title can't say "official"/)
    return true
  })
  // fixed: published, and the answer says what its certificates will name
  await t.run(ana, 'learn.setCourse', { projectId: t.projectId, course: { title: 'Budgets for teams', badge: { name: 'Money wizard' } } })
  const out = await t.run(ana, 'learn.publishCourse', { projectId: t.projectId })
  assert.deepEqual(out.certificate, { issuer: 'Team One', badgeName: 'Budgets for teams', library: false, note: 'The badge is named after the course title: a badge name is the course title or a short form of it.' })
  // a team renamed after publishing to a brand it does not hold: publishing again is refused
  t.teams.t1 = 'Microsoft Learn'
  await assert.rejects(t.run(ana, 'learn.publishCourse', { projectId: t.projectId }), (error) => error.code === 'certificate_policy' && /The issuer can't be "Microsoft"/.test(error.message))
})

test('shareable outside Slatebox: /verify with post links and a link preview, the address, the credential to download', async () => {
  const got = await finish(personal)
  const id = got.after.credential.certificateId
  const page = (await routesFor(got.t)('/verify/:id', { id })).body
  const verifyUrl = `https://app.example/verify/${id}`
  for (const words of [
    'AI 2010-2026 · issued by Ana Lima · verified by slatebox.test',
    'Copy the address', 'Add to LinkedIn', 'Share on LinkedIn', 'Post on X', 'Download the credential (JSON)',
    `<meta property="og:image" content="${verifyUrl}/badge.png">`,
    `<meta property="og:url" content="${verifyUrl}">`,
    '<meta property="og:title" content="Hal earned AI 2010-2026 basics">',
    '<meta property="og:description" content="AI 2010-2026 · issued by Ana Lima · verified by slatebox.test">',
  ]) assert.ok(page.includes(words), words)
  const links = shareLinks({ verifyUrl, badge: { name: 'AI 2010-2026 basics' }, issuedBy: { name: 'Ana Lima' } })
  assert.deepEqual(links.map((link) => link.id), ['share-linkedin', 'share-x'])
  assert.equal(new URL(links[0].href).searchParams.get('url'), verifyUrl)
  assert.equal(new URL(links[0].href).origin + new URL(links[0].href).pathname, 'https://www.linkedin.com/sharing/share-offsite/')
  const x = new URL(links[1].href)
  assert.deepEqual([x.origin + x.pathname, x.searchParams.get('url'), x.searchParams.get('text')], ['https://x.com/intent/post', verifyUrl, 'I earned AI 2010-2026 basics, issued by Ana Lima.'])
  // the credential downloads and checks out
  const json = await routesFor(got.t)('/verify/:id/credential.:ext', { id, ext: 'json' })
  assert.equal(json.statusCode, 200)
  const vc = typeof json.body === 'string' ? JSON.parse(json.body) : json.body
  assert.equal((await got.t.credentials.verifyCredential(vc)).ok, true)
  assert.equal(vc.issuer.name, 'Ana Lima')
  // the PDF says who verified it
  const view = got.t.learn.certificates.view(got.rows[0])
  const pdf = await certificatePdf(view)
  assert.ok((await pdfWords(pdf)).text.includes('verifiedbyapp.example'), 'PDF: verified by')
  // revoked: no post links and no preview
  await got.t.run(got.t.person('ana'), 'learn.revokeCertificate', { certificateId: id })
  const gone = (await routesFor(got.t)('/verify/:id', { id })).body
  assert.ok(!gone.includes('Share on LinkedIn') && !gone.includes('Post on X') && !gone.includes('og:image'))
  assert.deepEqual(shareLinks({ verifyUrl, revoked: true }), [])
})

// ---- the library everywhere (owner, 2026-12-05): a library course on a self-hosted install is the install's to issue ----

const SELF_HOST = { did: 'did:web:localhost%3A7171', name: 'Slatebox at localhost:7171', url: 'http://localhost:7171' }
const selfHostIssuer = () => platformIssuerName({ cloud: false, settings: {}, origin: 'http://localhost:7171' })

test('platformIssuerName: "Slatebox" on Cloud only; a self-hosted install names itself, or the name its administrator set', () => {
  assert.equal(platformIssuerName({ cloud: true, settings: { credentials: { issuer: { name: 'Acme' } } } }), 'Slatebox')
  assert.equal(platformIssuerName({ cloud: false, settings: {}, origin: 'https://learn.acme.example' }), 'Slatebox at learn.acme.example')
  assert.equal(platformIssuerName({ cloud: false, settings: { credentials: { issuer: { name: 'Acme Learning' } } }, origin: 'https://x.example' }), 'Acme Learning')
  assert.equal(platformIssuerName({ cloud: false }), 'This Slatebox server')
})

test('a Slatebox library course finished on a self-hosted install is issued by the install, signed with its own DID: the badge never names slatebox.com', async () => {
  const lib = await finish(async (t) => { await library(t) }, { issuer: SELF_HOST, platformIssuer: selfHostIssuer })
  assert.equal(lib.after.credential.issuedNow, true)
  assert.deepEqual([lib.rows[0].issuer, lib.rows[0].issuedBy], ['Slatebox at localhost:7171', { kind: 'library' }])
  const signed = await lib.t.vcCollections.credentials.find({}).toArray()
  assert.equal(signed.length, 1)
  const json = JSON.stringify(signed[0].credential)
  assert.equal(signed[0].credential.issuer.id, 'did:web:localhost%3A7171')
  assert.doesNotMatch(json, /slatebox\.com/, 'nothing in the signed badge says slatebox.com')
  assert.doesNotMatch(JSON.stringify(lib.rows[0]), /slatebox\.com/)
  // the LinkedIn link names the install, never Slatebox's company page, unless its administrator set one
  const view = lib.t.learn.certificates.view(lib.rows[0])
  assert.equal(view.issuedBy.name, 'Slatebox at localhost:7171')
})

test('a course brought in from a package is never a Slatebox library course, on Cloud or anywhere: its importer (or team) issues it', async () => {
  const imported = await finish(async (t) => {
    await t.libraryItems.insertOne({ _id: 'imp1', kind: 'course', origin: 'imported', status: 'published' })
    await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: 'imp1' } } })
  })
  assert.notEqual(imported.rows[0].issuer, 'Slatebox')
  assert.equal(imported.rows[0].issuedBy.kind, 'team')
  // even an id dressed as a built-in one, if the item there is not the built-in
  const dressed = await finish(async (t) => {
    await t.libraryItems.insertOne({ _id: LIBRARY_ITEM, kind: 'course', origin: 'imported', status: 'published' })
    await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: LIBRARY_ITEM } } })
  })
  assert.notEqual(dressed.rows[0].issuer, 'Slatebox')
})

test('with no signing key, a self-hosted install issues an unsigned completion record that never reads as a verifiable badge', async () => {
  const lib = await finish(async (t) => { await library(t) }, { signing: false, issuer: SELF_HOST, platformIssuer: selfHostIssuer, completionRecords: () => true })
  assert.equal(lib.rows.length, 1, 'the record is kept')
  assert.equal(await lib.t.vcCollections.credentials.find({}).toArray().then((docs) => docs.length), 0, 'nothing signed')
  const view = lib.t.learn.certificates.view(lib.rows[0])
  assert.equal(view.kind, 'completion-record')
  assert.equal(view.credential, null)
  assert.equal(view.note, 'Completion record from Slatebox at localhost:7171. Not a verifiable badge.')
  assert.doesNotMatch(JSON.stringify(view), /slatebox\.com/)
  // a server with its key issues certificates as before
  const signed = await finish(async (t) => { await library(t) }, { issuer: SELF_HOST, platformIssuer: selfHostIssuer, completionRecords: () => false })
  assert.equal(signed.t.learn.certificates.view(signed.rows[0]).kind, 'certificate')
})

test('an author\'s credential signed by a self-hosted install says the install hosts the course and signs it, never Slatebox', () => {
  assert.equal(issuedOnNote(), ISSUED_ON)
  assert.equal(issuedOnNote('Slatebox'), ISSUED_ON, 'Slatebox Cloud keeps its words')
  const row = { _id: 'r1', seq: 1, entryHash: 'e', chain: 'c', issuer: 'Walkers', issuedBy: { kind: 'team' }, orgId: 'o1', course: { projectId: 'p1', title: 'Security awareness', version: 1 }, issuedAt: '2026-12-05T00:00:00.000Z' }
  const user = { emails: [{ address: 'ana@example.com', verified: true }] }
  const onInstall = credentialInput(row, user, { verifyUrl: 'https://learn.example/verify/r1', host: platformIssuerName({ origin: 'https://learn.example' }) })
  assert.match(onInstall.author.description, /^Issued on Slatebox at learn\.example\. Slatebox at learn\.example hosts this course and signs this credential/)
  assert.doesNotMatch(onInstall.author.description, /Issued on Slatebox\. Slatebox hosts/)
  const onCloud = credentialInput(row, user, { verifyUrl: 'https://app.slatebox.com/verify/r1', host: platformIssuerName({ cloud: true }) })
  assert.equal(onCloud.author.description, ISSUED_ON)
})

test('a certificate\'s files say who verified it exactly as its page does: for a library course, a team, a person, without a key, and never with a wrong signature', async () => {
  const drawn = async (t, id) => {
    const [file, page] = [await t.learn.certificates.fileRecord(id), await t.learn.certificates.publicRecord(id)]
    const svgs = [file, page].map((record) => certificateSvg(record, { paper: 'letter' }))
    assert.equal(svgs[0], svgs[1])
    return { by: verifiedByOf(file), svg: svgs[0] }
  }
  const unsigned = { signing: false, issuer: SELF_HOST, platformIssuer: selfHostIssuer, completionRecords: () => true }
  for (const [label, change, options, by] of [['library', library, {}, 'slatebox.test'], ['team', async () => {}, {}, 'slatebox.test'], ['person', personal, {}, 'slatebox.test'], ['library, no key', library, unsigned, 'app.example']]) {
    const { t, rows } = await finish(change, options) // eslint-disable-line no-await-in-loop
    const right = await drawn(t, rows[0]._id) // eslint-disable-line no-await-in-loop
    assert.equal(right.by, by, label)
    if (options.signing === false) continue // eslint-disable-line no-continue
    // the stored signature is of other words: the page takes the line away, and so do the files
    const [held] = await t.vcCollections.credentials.find({}).toArray() // eslint-disable-line no-await-in-loop
    const broken = structuredClone(await t.credentials.getCredential(held._id)) // eslint-disable-line no-await-in-loop
    const { getCredential } = t.credentials
    t.credentials.getCredential = async () => ({ ...broken, name: 'Something else' })
    const wrong = await drawn(t, rows[0]._id) // eslint-disable-line no-await-in-loop
    t.credentials.getCredential = getCredential
    if (label === 'library') { assert.equal(wrong.by, null); assert.notEqual(wrong.svg, right.svg) }
  }
})
