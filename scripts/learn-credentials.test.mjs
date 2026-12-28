// Course certificates, assignments and the learners report (Slatebox Learn U4): a certificate is issued once when a
// learner completes a course, never for an agent's practice; it sits on the course's hash chain and anyone checks it on
// /verify/<id> (a tampered record shows); it lapses by recertMonths; managers assign a course (access given, an
// address's invitation claimed at sign-in) and read the learners report, which nobody else may.
// Through the real registry, projects core, learn stores and the verify routes over in-memory stores.
import { certificateLook } from '../web/app/server/learn/certificate-look.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { addMonths, RENEW_DAYS } from '../web/app/server/learn/certificates.mjs'
import { badgeSvg, certificatePdf, linkedInAddUrl } from '../web/app/server/learn/certificate-render.mjs'
import { recordHash, verifyRecords } from '../web/app/server/attestations/core.mjs'
import { learnerStatus, reportCsv, reportFileName } from '../web/app/imports/api/common/learn/report.mjs'
import { DAY, routesFor, world } from './learn-test-world.mjs'

// ---- certificates ----------------------------------------------------------------------------------------------

test('certify: completing the course issues one certificate, once; the toast\'s credential comes back with it', async () => {
  const t = await world()
  const ben = t.person('ben')
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(ben)
  const after = await t.submit(ben, 2)
  assert.equal(after.credential.issuedNow, true)
  const id = after.credential.certificateId
  assert.match(after.credential.verifyUrl, new RegExp(`^https://app\\.example/verify/${id}$`))
  // once: reading progress, seeing more, submitting again never issue another
  const p = await t.run(ben, 'learn.progress', { projectId: t.projectId })
  assert.deepEqual([p.progress.credentialId, p.progress.credential.certificateId, p.progress.credential.issuedNow], [id, id, false])
  await t.submit(ben, 2)
  await t.run(ben, 'learn.markSeen', { projectId: t.projectId, stepId: 'lesson', event: 'open' })
  assert.equal(t.certCollection.docs().length, 1)
  assert.equal(t.issued.length, 1, 'one learn.credential_issued entry')
  const entry = t.issued[0]
  assert.equal(entry.action, 'learn.credential_issued')
  assert.deepEqual([entry.target.type, entry.target.id, entry.details.certificateId, entry.details.seq, entry.orgId], ['project', t.projectId, id, 1, 't1'])
  // what it says
  const { certificate } = await t.run(ben, 'learn.getCertificate', { certificateId: id })
  assert.equal(certificate.mine, true)
  assert.deepEqual([certificate.learner.name, certificate.course.title, certificate.course.version, certificate.issuer, certificate.badge.name, certificate.badge.color], ['Ben', 'AI 2010-2026', 1, 'Team One', 'AI 2010-2026 basics', '#7c3aed'])
  assert.deepEqual(certificate.score, { score: 2, max: 2, percent: 100 })
  assert.equal(certificate.expiresAt, null, 'no recertMonths: it never lapses')
  assert.equal(certificate.chainOk, true)
  assert.equal('userId' in certificate.learner, false, 'never the learner\'s account')
  assert.ok(!JSON.stringify(certificate).includes('ben@example.com'))
  // someone else reads it too, as not theirs; list_certificates lists only one's own
  assert.equal((await t.run(t.person('eve'), 'learn.getCertificate', { certificateId: id })).certificate.mine, false)
  assert.deepEqual((await t.run(ben, 'learn.certificates', {})).certificates.map((c) => c.certificateId), [id])
  assert.deepEqual((await t.run(t.person('eve'), 'learn.certificates', {})).certificates, [])
  await assert.rejects(t.run(ben, 'learn.getCertificate', { certificateId: 'certnope0000000000000' }), { status: 404 })
})

test('certify refuses when a graded check was passed only by an agent\'s practice; the learner\'s own pass earns it', async () => {
  const t = await world()
  const ben = t.person('ben')
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(ben)
  // an agent passes the check for ben: practice, never a step done, never a certificate
  const viaAgent = await t.submit(t.token('ben'), 2)
  assert.equal(viaAgent.credential, null)
  assert.equal(t.certCollection.docs().length, 0)
  // even with progress that says the course is complete (a forged or merged document), the attempts are read again
  const drive = await t.w.projects.findOne({ _id: t.projectId })
  const forged = { lesson: { dwellAt: new Date() }, check: { bestApp: { score: 2, max: 2 } } }
  const refused = await t.learn.certificates.certify({ drive, course: drive.course, learner: { userId: 'ben', guestId: null, key: 'user:ben' }, steps: forged })
  assert.equal(refused.refused, 'agent_attempt')
  assert.match(refused.message, /only by an agent's practice/)
  assert.equal(t.certCollection.docs().length, 0)
  // ben's own pass
  const own = await t.submit(ben, 1)
  assert.equal(own.credential.issuedNow, true)
  const [row] = t.certCollection.docs()
  assert.deepEqual(row.score, { score: 1, max: 2, percent: 50 })
  // a guest completes it: no certificate until they sign up
  const share = await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, link: 'viewer' })
  const linkKey = share.link.url.split('/p/')[1]
  const gina = t.guest('gina')
  await t.run(gina, 'learn.markSeen', { projectId: t.projectId, stepId: 'lesson', event: 'open', linkKey })
  t.clock.add(21_000)
  await t.run(gina, 'learn.markSeen', { projectId: t.projectId, stepId: 'lesson', event: 'stay', linkKey })
  const asGuest = await t.submit(gina, 2)
  assert.equal(asGuest.credential, null)
  assert.equal(t.certCollection.docs().length, 1)
  // signing up claims it (guest handover): then the certificate is issued to the account
  await t.learn.attempts.claimGuest('gina', 'hal')
  await t.learn.progress.claimGuest('gina', 'hal')
  assert.equal(await t.learn.courses.certifyPending('hal'), 1)
  assert.deepEqual(t.certCollection.docs().map((c) => [c.learner.name, c.seq]).sort(), [['Ben', 1], ['Hal', 2]])
  // the handover calls it
  const meteor = readFileSync(new URL('../web/app/server/learn/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /if \(total\) await learn\.courses\.certifyPending\(userId\)/)
})

test('expiry: recertMonths on the calendar; an assignment\'s recertMonths wins; renewal opens 30 days before it lapses', async () => {
  assert.equal(addMonths(new Date('2026-01-31T09:00:00Z'), 1).toISOString(), '2026-02-28T09:00:00.000Z')
  assert.equal(addMonths(new Date('2028-01-31T09:00:00Z'), 1).toISOString(), '2028-02-29T09:00:00.000Z')
  assert.equal(addMonths(new Date('2026-12-03T10:00:00Z'), 12).toISOString(), '2027-12-03T10:00:00.000Z')
  assert.equal(addMonths(new Date('2026-12-03T10:00:00Z'), 0), null)
  const t = await world()
  await t.run(t.person('ana'), 'learn.setCourse', { projectId: t.projectId, course: { recertMonths: 12 } })
  await t.run(t.person('ana'), 'learn.publishCourse', { projectId: t.projectId })
  // cy: the course's 12 months; ben: his assignment's 6
  await t.run(t.person('ana'), 'learn.assign', { projectId: t.projectId, userId: 'ben', recertMonths: 6 })
  await t.run(t.person('ana'), 'learn.assign', { projectId: t.projectId, userId: 'cy' })
  for (const who of ['ben', 'cy']) {
    await t.read(t.person(who))
    await t.submit(t.person(who), 2)
  }
  const byName = Object.fromEntries(t.certCollection.docs().map((c) => [c.learner.name, c]))
  assert.equal(byName.Cy.expiresAt.toISOString(), addMonths(byName.Cy.issuedAt, 12).toISOString())
  assert.equal(byName.Ben.expiresAt.toISOString(), addMonths(byName.Ben.issuedAt, 6).toISOString())
  // not yet in the renewal window: passing again changes nothing
  t.clock.add(100 * DAY)
  await t.submit(t.person('ben'), 2)
  assert.equal(t.certCollection.docs().length, 2)
  // lapsed: it says so; the check passed again (after the window opened) issues the next, which renews it
  t.clock.add(90 * DAY)
  const lapsed = (await t.run(t.person('ben'), 'learn.getCertificate', { certificateId: byName.Ben._id })).certificate
  assert.equal(lapsed.expired, true)
  // the attempt from before the window does not renew it
  const stale = await t.learn.certificates.certify({ drive: await t.w.projects.findOne({ _id: t.projectId }), course: (await t.w.projects.findOne({ _id: t.projectId })).course, learner: { userId: 'ben', guestId: null, key: 'user:ben' }, steps: (await t.learn.progress.get(t.projectId, { userId: 'ben', key: 'user:ben' })).steps })
  assert.equal(stale.refused, 'renew_checks')
  assert.deepEqual([stale.certificate.certificateId, stale.certificate.expired], [byName.Ben._id, true], 'the lapsed one is still shown')
  const lapsedProgress = (await t.run(t.person('ben'), 'learn.progress', { projectId: t.projectId })).progress.credential
  assert.deepEqual([lapsedProgress.certificateId, lapsedProgress.expired, lapsedProgress.issuedNow], [byName.Ben._id, true, false])
  const renewed = await t.submit(t.person('ben'), 2)
  assert.equal(renewed.credential.issuedNow, true)
  const next = (await t.run(t.person('ben'), 'learn.getCertificate', { certificateId: renewed.credential.certificateId })).certificate
  assert.deepEqual([next.renews, next.expired, next.seq], [byName.Ben._id, false, 3])
  assert.equal((await t.run(t.person('ben'), 'learn.progress', { projectId: t.projectId })).progress.credentialId, next.certificateId)
  assert.ok(RENEW_DAYS === 30)
})

test('the chain: verifyRecords passes; an edited or removed certificate fails /verify, and the activity log catches a rewritten head', async () => {
  const t = await world()
  for (const who of ['ben', 'cy', 'dee']) {
    await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: who, role: 'viewer' })
    await t.read(t.person(who))
    await t.submit(t.person(who), 2)
  }
  const rows = (await t.store.all(t.projectId))
  assert.deepEqual(rows.map((r) => r.seq), [1, 2, 3])
  assert.equal(verifyRecords(rows).ok, true)
  for (const row of rows) assert.equal(recordHash(row), row.entryHash)
  const call = routesFor(t)
  const id = rows[1]._id
  let json = await call('/verify/:id.json', { id })
  assert.equal(json.statusCode, 200)
  assert.equal(json.body.chainOk, true)
  // a score changed in the store: the record no longer matches its hash
  t.certCollection.rows.get(id).score = { score: 2, max: 2, percent: 100 }
  t.certCollection.rows.get(id).learner.name = 'Mallory'
  json = await call('/verify/:id.json', { id })
  assert.equal(json.body.chainOk, false)
  let page = await call('/verify/:id', { id })
  assert.equal(page.statusCode, 200)
  assert.match(page.body, /does not check out/)
  // fixed again, then the middle one removed: missing
  const t2 = await world()
  for (const who of ['ben', 'cy', 'dee']) {
    await t2.run(t2.person('ana'), 'projects.share', { projectId: t2.projectId, userId: who, role: 'viewer' })
    await t2.read(t2.person(who))
    await t2.submit(t2.person(who), 2)
  }
  const [first, middle, last] = await t2.store.all(t2.projectId)
  t2.certCollection.rows.delete(middle._id)
  assert.equal((await routesFor(t2)('/verify/:id.json', { id: first._id })).body.chainOk, false)
  // the newest removed: the log still names seq 3
  t2.certCollection.rows.set(middle._id, middle)
  t2.certCollection.rows.delete(last._id)
  assert.equal((await routesFor(t2)('/verify/:id.json', { id: first._id })).body.chainOk, false)
  t2.certCollection.rows.set(last._id, last)
  assert.equal((await routesFor(t2)('/verify/:id.json', { id: first._id })).body.chainOk, true)
})

test('a file reads its one certificate, never the course\'s chain; pages opened together share one reading, and the next reads afresh', async () => {
  const t = await world()
  for (const who of ['ben', 'cy', 'dee']) {
    await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: who, role: 'viewer' })
    await t.read(t.person(who))
    await t.submit(t.person(who), 2)
  }
  const rows = await t.store.all(t.projectId), id = rows[1]._id
  const all = t.store.all
  let read = 0
  t.store.all = (...given) => { read += 1; return all(...given) }
  const call = routesFor(t)
  for (const ext of ['svg', 'pdf']) assert.equal((await call('/verify/:id/certificate.:ext', { id, ext })).statusCode, 200)
  assert.equal((await call('/verify/:id/badge.:ext', { id, ext: 'svg' })).statusCode, 200)
  assert.equal(read, 0)
  const one = await t.learn.certificates.fileRecord(id)
  assert.deepEqual([one.certificateId, one.chainOk, one.learner.name], [id, true, (await t.learn.certificates.publicRecord(id)).learner.name])
  // (everything a file draws, 'verified by' too: a library course's certificate has that line from its record alone)
  const drawn = (record) => certificateLook({ ...record, issuedBy: { ...record.issuedBy, library: true } })
  const page = await t.learn.certificates.publicRecord(id)
  assert.deepEqual(one, page)
  assert.deepEqual(drawn(one), drawn(page))
  assert.match(JSON.stringify(drawn(one)), /verified by/i)
  read = 0
  const together = await Promise.all(Array.from({ length: 20 }, () => call('/verify/:id.json', { id })))
  assert.ok(together.every((res) => res.body.chainOk === true))
  assert.ok(read < 20, `${read} readings for 20 at once`)
  t.certCollection.rows.get(id).score = { score: 2, max: 2, percent: 1 }
  assert.equal((await call('/verify/:id.json', { id })).body.chainOk, false, 'nothing of an earlier reading is kept')
  assert.equal((await t.learn.certificates.fileRecord(id)).chainOk, false)
})

test('/verify/<id>.json, the page, the badge and the LinkedIn address', async () => {
  const t = await world()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  const { credential } = await t.submit(t.person('ben'), 2)
  const call = routesFor(t)
  const json = await call('/verify/:id.json', { id: credential.certificateId })
  assert.equal(json.statusCode, 200)
  assert.deepEqual(Object.keys(json.body).sort(), [
    'badge', 'badgeUrls', 'certificateId', 'chain', 'chainOk', 'checks', 'course', 'credential', 'credentialCheck', 'entryHash', 'expired', 'expiresAt', 'issuedAt', 'issuedBy', 'issuer',
    'kind', 'learner', 'linkedInUrl', 'previous', 'renews', 'revoked', 'revokedAt', 'score', 'seq', 'steps', 'verifyUrl',
  ])
  assert.deepEqual([json.body.kind, json.body.learner, json.body.course.version, json.body.badgeUrls.svg], ['certificate', { name: 'Ben' }, 1, `https://app.example/verify/${credential.certificateId}/badge.svg`])
  // a team's course: issued by the team, verified by the server that signed it (or keeps its chain)
  assert.deepEqual(json.body.issuedBy, { name: 'Team One', kind: 'team', library: false, verifiedBy: json.body.credentialCheck ? 'slatebox.test' : 'app.example' })
  for (const hidden of ['issueKey', 'attemptIds', 'userId', 'orgId']) assert.ok(!JSON.stringify(json.body).includes(`"${hidden}"`), hidden)
  const page = await call('/verify/:id', { id: credential.certificateId })
  assert.equal(page.statusCode, 200)
  assert.match(page.headers['Content-Security-Policy'], /script-src 'nonce-n0nce'/)
  for (const words of ['Ben earned AI 2010-2026 basics', `AI 2010-2026 · issued by Team One · verified by ${json.body.issuedBy.verifiedBy}`, 'AI 2010-2026, version 1', '2 of 2 (100%)', 'Does not lapse', 'Unbroken', 'Add to LinkedIn', 'Download the credential (JSON)', 'Badge with credential (PNG)', 'Copy the address', '<svg']) assert.ok(page.body.includes(words), words)
  const linked = new URL(json.body.linkedInUrl)
  assert.equal(linked.origin + linked.pathname, 'https://www.linkedin.com/profile/add')
  assert.deepEqual([linked.searchParams.get('startTask'), linked.searchParams.get('name'), linked.searchParams.get('organizationName'), linked.searchParams.get('certId'), linked.searchParams.get('certUrl')],
    ['CERTIFICATION_NAME', 'AI 2010-2026 basics', 'Team One', credential.certificateId, json.body.verifyUrl])
  assert.equal(linkedInAddUrl({ ...json.body, expiresAt: '2027-06-03T00:00:00Z' }).includes('expirationYear=2027'), true)
  const svg = await call('/verify/:id/badge.:ext', { id: credential.certificateId, ext: 'svg' })
  assert.equal(svg.kind, 'image/svg+xml')
  assert.match(svg.body, /^<svg[^>]+viewBox="0 0 400 400"/)
  assert.ok(svg.body.includes('#7c3aed'))
  const png = await call('/verify/:id/badge.:ext', { id: credential.certificateId, ext: 'png' })
  assert.deepEqual([png.statusCode, png.kind], [200, 'image/png'])
  assert.equal((await call('/verify/:id/badge.:ext', { id: credential.certificateId, ext: 'gif' })).statusCode, 404)
  assert.equal((await call('/verify/:id/badge.:ext', { id: 'certnope0000000000000', ext: 'svg' })).statusCode, 404)
  // a name with markup is text on the page and in the badge
  assert.ok(!badgeSvg({ name: '<script>x</script>' }).includes('<script>'))
  assert.ok(badgeSvg({ name: 'x', expired: true }).includes('Lapsed'))
  const pdf = await certificatePdf(json.body)
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
})

// ---- assignments and the report ------------------------------------------------------------------------------

test('learn.assign: a person without access becomes a viewer; an address with no account is invited and its assignment claimed at sign-in; managers only', async () => {
  const t = await world()
  const projectId = t.projectId
  // fay cannot open the project: assigning lets her in as a viewer
  assert.equal(await t.w.access.roleFor({ _id: 'fay' }, projectId), null)
  const a = await t.run(t.person('ana'), 'learn.assign', { projectId, userId: 'fay', dueAt: '2026-12-31' })
  assert.deepEqual([a.granted, a.invited, a.assignment.assignee, a.assignment.dueAt], [true, false, { userId: 'fay' }, '2026-12-31T00:00:00.000Z'])
  assert.equal(await t.w.access.roleFor({ _id: 'fay' }, projectId), 'viewer')
  // a role someone has is never lowered
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'cy', role: 'editor' })
  assert.equal((await t.run(t.person('ana'), 'learn.assign', { projectId, email: 'CY@example.com' })).granted, false)
  assert.equal(await t.w.access.roleFor({ _id: 'cy' }, projectId), 'editor')
  // again: the same assignment, a new due date
  const again = await t.run(t.person('ana'), 'learn.assign', { projectId, userId: 'fay', dueAt: '2027-01-15' })
  assert.deepEqual([again.updated, again.granted, again.assignment.assignmentId], [true, false, a.assignment.assignmentId])
  // an address with no account: a project invitation
  const invite = await t.run(t.person('ana'), 'learn.assign', { projectId, email: 'Ivy@Example.com' })
  assert.deepEqual([invite.invited, invite.granted, invite.assignment.assignee], [true, true, { email: 'ivy@example.com' }])
  assert.equal((await t.run(t.person('ana'), 'learn.report', { projectId })).invited[0].email, 'ivy@example.com')
  // ivy signs up with that address verified: the invitation becomes her grant, the assignment hers
  await t.w.users.insertOne({ _id: 'ivy', profile: { firstName: 'Ivy' }, emails: [{ address: 'ivy@example.com', verified: true }] })
  const ivy = await t.w.users.findOne({ _id: 'ivy' })
  assert.equal(await t.w.core.claimInvites(ivy), 1)
  assert.equal(await t.learn.assignments.claim(ivy), 1)
  assert.equal(await t.w.access.roleFor({ _id: 'ivy' }, projectId), 'viewer')
  const after = await t.run(t.person('ana'), 'learn.report', { projectId })
  assert.deepEqual(after.invited, [])
  assert.ok(after.learners.some((row) => row.userId === 'ivy' && row.assigned && row.status === 'not_started'))
  // the whole team, through its grant: your own team only, by someone who may share with it (a team admin here)
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'dee', role: 'manager' })
  await assert.rejects(t.run(t.person('dee'), 'learn.assign', { projectId, teamId: 't2' }), (e) => e.status === 403 && /your own team/.test(e.message))
  assert.equal(await t.w.access.roleFor({ _id: 'ben' }, projectId), null)
  const teamWide = await t.run(t.person('dee'), 'learn.assign', { projectId, teamId: 't1', dueAt: '2027-01-31' })
  assert.deepEqual([teamWide.granted, teamWide.assignment.assignee], [true, { teamId: 't1' }])
  assert.equal(await t.w.access.roleFor({ _id: 'ben' }, projectId), 'viewer')
  const withTeam = Object.fromEntries((await t.run(t.person('dee'), 'learn.report', { projectId })).learners.map((row) => [row.userId, row]))
  assert.deepEqual([withTeam.ben?.viaTeam, withTeam.ben?.dueAt, 'ana' in withTeam], [true, '2027-01-31T00:00:00.000Z', false], 'the team\'s members, never the owner')
  assert.equal(withTeam.fay.viaTeam, false, 'fay\'s own assignment')
  const team = await t.run(t.person('dee'), 'learn.assign', { projectId: (await t.run(t.person('dee'), 'projects.create', { name: 'Dee course' })).projectId, teamId: 't1' }).catch((e) => e)
  assert.equal(team.code, 'no_course', 'a project that is no course is refused')
  // who may: a manager or the owner, signed in; a token with projects:write as its person
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
  await assert.rejects(t.run(t.person('ben'), 'learn.assign', { projectId, userId: 'fay' }), { status: 403 })
  await assert.rejects(t.run(t.person('cy'), 'learn.assign', { projectId, userId: 'fay' }), { status: 403 }, 'an editor is no manager')
  await assert.rejects(t.run(t.person('eve'), 'learn.assign', { projectId, userId: 'fay' }), { status: 404 })
  await assert.rejects(t.run(t.token('ana', ['projects:read']), 'learn.assign', { projectId, userId: 'fay' }), { code: 'insufficient_scope' })
  await assert.rejects(t.run(t.person('ana'), 'learn.assign', { projectId, userId: 'fay', email: 'x@example.com' }), { status: 400 })
  await assert.rejects(t.run(t.person('ana'), 'learn.assign', { projectId, userId: 'gus' }), { status: 404 }, 'a guest account is nobody to assign')
  // unassign
  assert.equal((await t.run(t.person('ana'), 'learn.unassign', { projectId, assignmentId: a.assignment.assignmentId })).ok, true)
  await assert.rejects(t.run(t.person('ana'), 'learn.unassign', { projectId, assignmentId: a.assignment.assignmentId }), { status: 404 })
})

test('learn.report: managers and the owner see every learner; members, editors and learners never see anyone else', async () => {
  const t = await world()
  const projectId = t.projectId
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'ben', role: 'viewer' })
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'cy', role: 'editor' })
  await t.run(t.person('ana'), 'projects.share', { projectId, userId: 'dee', role: 'manager' })
  await t.run(t.person('ana'), 'learn.assign', { projectId, userId: 'fay', dueAt: '2026-12-01' })
  await t.read(t.person('ben'))
  await t.submit(t.person('ben'), 2)
  await t.read(t.person('cy'))
  await t.submit(t.token('cy'), 2)
  for (const who of ['ben', 'cy']) await assert.rejects(t.run(t.person(who), 'learn.report', { projectId }), (e) => e.status === 403 && /Only a manager/.test(e.message), who)
  await assert.rejects(t.run(t.person('eve'), 'learn.report', { projectId }), { status: 404 })
  await assert.rejects(t.run(t.guest('gina'), 'learn.report', { projectId }), (e) => [403, 404].includes(e.status))
  for (const who of ['ana', 'dee']) {
    const r = await t.run(t.person(who), 'learn.report', { projectId })
    const rows = Object.fromEntries(r.learners.map((row) => [row.userId, row]))
    assert.deepEqual(Object.keys(rows).sort(), ['ben', 'cy', 'fay'])
    assert.deepEqual([rows.ben.status, rows.ben.percent, rows.ben.checks[0].score, Boolean(rows.ben.certificateUrl)], ['certified', 100, 2, true])
    assert.deepEqual([rows.cy.status, rows.cy.checks[0].score], ['in_progress', null], 'an agent\'s practice is no score of theirs')
    assert.deepEqual([rows.fay.status, rows.fay.assigned, rows.fay.overdue], ['not_started', true, true])
    assert.deepEqual([r.totals.certified, r.totals.overdue], [1, 1])
    assert.ok(!JSON.stringify(r).includes('@example.com'), 'no addresses of people with accounts')
  }
  // the CSV: a column per check, formulas written as text
  const r = await t.run(t.person('ana'), 'learn.report', { projectId })
  const csv = reportCsv({ ...r, learners: [...r.learners, { ...r.learners[0], name: '=HYPERLINK("x")' }] })
  const lines = csv.trim().split('\r\n')
  assert.equal(lines[0], 'Name,Status,Assigned,Due,Overdue,Steps done,Steps,Percent,Started,Finished,Best: AlexNet check,Certificate,Issued,Lapses')
  assert.ok(lines.some((line) => line.startsWith('Ben,Certified,No,,,2,2,100,')))
  assert.ok(lines.some((line) => line.startsWith('"\'=HYPERLINK(""x"")"')))
  assert.equal(reportFileName('AI 2010-2026', new Date('2026-12-03T00:00:00Z')), 'ai-2010-2026-learners-2026-12-03.csv')
  assert.equal(learnerStatus({ certificate: { expired: true } }), 'lapsed')
})

// ---- the contract, the UI and the enterprise extras ----------------------------------------------------------------

test('the contract: every U4 action on every surface, in the learning toolset', () => {
  const contract = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/contract.json', import.meta.url), 'utf8'))
  const EXPECTED = {
    'learn.certificates': ['GET /api/v1/learning/certificates', 'list_certificates', 'projects:read'],
    'learn.getCertificate': ['GET /api/v1/learning/certificates/{certificateId}', 'get_certificate', 'projects:read'],
    'learn.assign': ['POST /api/v1/projects/{projectId}/course/assignments', 'assign_course', 'projects:write'],
    'learn.unassign': ['DELETE /api/v1/projects/{projectId}/course/assignments/{assignmentId}', 'unassign_course', 'projects:write'],
    'learn.report': ['GET /api/v1/projects/{projectId}/course/report', 'course_report', 'projects:read'],
  }
  for (const [id, [route, tool, scope]] of Object.entries(EXPECTED)) {
    const action = contract.actions.find((item) => item.id === id)
    assert.ok(action, id)
    assert.equal(`${action.http.method} ${action.http.path}`, route, id)
    assert.equal(action.tool.name, tool, id)
    assert.equal(action.scope, scope, id)
  }
  const client = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/generated/client.json', import.meta.url), 'utf8'))
  for (const id of Object.keys(EXPECTED)) assert.ok(client.methods.some((m) => m.name === id), `${id} in the MCP package's client`)
  // the submit and progress answers carry the certificate earned
  const submit = contract.actions.find((a) => a.id === 'learn.submit')
  assert.ok(JSON.stringify(submit).includes('credential'))
})

test('the Course tab: a Learners table with CSV for managers, Assign, badge and recert settings; My learning lists certificates; a toast on earning', () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
  const panel = read('ui/components/projects/CoursePanel.jsx')
  assert.match(panel, /course\.canPublish && <CourseLearners/)
  const learners = read('ui/components/projects/CourseLearners.jsx')
  for (const words of ['learnApi.report', 'learnApi.assign', 'learnApi.unassign', 'reportCsv', 'Download CSV', 'Assign']) assert.ok(learners.includes(words), words)
  assert.match(panel, /recertMonths/)
  assert.match(panel, /Badge name/)
  const mine = read('ui/components/projects/MyLearning.jsx')
  assert.match(mine, /learnApi\.certificates\(\)/)
  assert.match(mine, /Lapses|lapsed/i)
  const toast = read('ui/components/learn/CertificateToast.jsx')
  assert.match(toast, /View certificate/)
  assert.match(read('ui/components/learn/LearnBar.jsx'), /CertificateToast/)
  const api = read('api/client/learn.js')
  for (const method of ['learn.certificates', 'learn.getCertificate', 'learn.assign', 'learn.unassign', 'learn.report']) assert.ok(api.includes(`'${method}'`), method)
})

test('enterprise extras live only in enterprise/ and are imported only from there; the MIT code never reaches them', () => {
  const root = new URL('../', import.meta.url).pathname
  const files = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === 'generated' || name.startsWith('.')) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(mjs|js|jsx)$/.test(name)) files.push(path)
    }
  }
  walk(join(root, 'web/app/server'))
  walk(join(root, 'web/app/imports'))
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    assert.ok(!/(?:from|import)\s*\(?\s*['"][^'"]*enterprise\/(?:server\/)?learn\//.test(text), `${file} imports the enterprise learning code`)
  }
  const ent = (path) => readFileSync(join(root, 'enterprise', path), 'utf8')
  assert.match(ent('server/index.js'), /registerTeamLearning\(api/)
  for (const path of ['server/learn/index.mjs', 'server/learn/service.mjs', 'server/learn/actions.mjs', 'server/learn/meteor.js']) {
    assert.match(ent(path), /Licensed under the Slatebox Enterprise License/, path)
  }
})
