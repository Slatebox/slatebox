// Free Slatebox Pro for teachers and staff: verification (web/app/server/education/verify.mjs) and its
// Meteor glue (server/education/meteor.js): the email link (once, 24 hours, this account only), school
// sign-in (Google hd, Microsoft xms_edov), students, one address per account, the school's day cap,
// review, the yearly reminder and lapse, and no pay links anywhere on the way.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/education-verify.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  EDUCATION_COPY, MICROSOFT_CONSUMER_TENANT, TOKEN_MS, confirmCheck, emailHash, newToken, requestCheck, signInCheck, startCheck, tokenHash, yearlyStep,
} from '../web/app/server/education/verify.mjs'
import { useDomainData } from '../web/app/server/education/domains.mjs'
import { DAY_MS, educationActive } from '../web/app/imports/api/education/entitlement.mjs'
import { DEFAULT_EDUCATION } from '../web/app/server/metering/education.mjs'
import { educationLinkMail, educationReminderMail, educationDecisionMail } from '../web/app/server/education/mail.mjs'
import { loginDestination } from '../web/app/imports/api/common/login-return.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 11, 3, 12)
const settings = { ...DEFAULT_EDUCATION }
const ana = { _id: 'ana', emails: [{ address: 'ana@example.org', verified: true }] }
useDomainData({ academic: { suffixes: ['ac.za'], stoplist: [], domains: ['harvard.edu'] }, k12: { hosts: ['dadeschools.net'] } })

test('the link: a recognized school address, confirmed, gets a link; the address is kept only as a hash', () => {
  const answer = startCheck({ user: ana, email: 'Ms.Lee+slatebox@DadeSchools.net', attest: true, settings, now: NOW })
  assert.deepEqual(answer, { ok: true, kind: 'link', address: 'ms.lee@dadeschools.net', domain: 'dadeschools.net', track: 'k12', emailHash: emailHash('ms.lee@dadeschools.net') })
  assert.equal(emailHash('MS.LEE+x@dadeschools.net'), emailHash('ms.lee@dadeschools.net'), 'one hash for every way of writing it')
  assert.match(answer.emailHash, /^[0-9a-f]{64}$/)
  assert.equal(startCheck({ user: ana, email: 'prof@fas.harvard.edu', attest: true, settings, now: NOW }).track, 'higher-ed')
})

test('every way asks the confirmation; a guest or nobody is refused; the plan switched off refuses', () => {
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: false, settings, now: NOW }).code, 'attest')
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', settings, now: NOW }).code, 'attest')
  assert.equal(startCheck({ user: { _id: 'g', isAnonymous: true }, email: 'ms.lee@dadeschools.net', attest: true, settings, now: NOW }).code, 'sign-in')
  assert.equal(startCheck({ user: null, email: 'ms.lee@dadeschools.net', attest: true, settings, now: NOW }).code, 'sign-in')
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: true, settings: { ...settings, on: false }, now: NOW }).code, 'off')
  assert.equal(EDUCATION_COPY.attest, 'Confirm that you teach or work at this school and are not a student.')
})

test('personal mail, a denied school, an unknown school, and a bad address each get their own answer', () => {
  assert.equal(startCheck({ user: ana, email: 'teacher@gmail.com', attest: true, settings, now: NOW }).code, 'public-mail')
  const denied = startCheck({ user: ana, email: 't@dadeschools.net', attest: true, settings, lists: { deny: ['dadeschools.net'] }, now: NOW })
  assert.equal(denied.code, 'denied')
  assert.equal(denied.canRequest, true)
  const unknown = startCheck({ user: ana, email: 't@stmarys-academy.org', attest: true, settings, now: NOW })
  assert.deepEqual([unknown.code, unknown.canRequest, unknown.domain], ['unrecognized', true, 'stmarys-academy.org'])
  assert.equal(startCheck({ user: ana, email: 'not an address', attest: true, settings, now: NOW }).code, 'invalid')
})

test('students: a student subdomain or the roster blocks; a numbered or class-year address goes to review', () => {
  assert.equal(startCheck({ user: ana, email: 'kid@students.dadeschools.net', attest: true, settings, now: NOW }).code, 'student')
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: true, settings, rosterStudent: true, now: NOW }).code, 'student')
  const numbered = startCheck({ user: ana, email: '1234567@dadeschools.net', attest: true, settings, now: NOW })
  assert.deepEqual([numbered.ok, numbered.kind, numbered.reason], [true, 'review', 'student-like'])
  assert.equal(startCheck({ user: ana, email: '2027jdoe@dadeschools.net', attest: true, settings, now: NOW }).kind, 'review')
  assert.match(EDUCATION_COPY.student, /teacher's class/)
})

test('one school address verifies one account', () => {
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: true, settings, takenBy: 'ben', now: NOW }).code, 'taken')
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: true, settings, takenBy: 'ana', now: NOW }).ok, true, 'their own')
  const meteor = read('web/app/server/education/meteor.js')
  assert.match(meteor, /createIndex\(\{ 'education\.emailHash': 1 \}, \{ unique: true, partialFilterExpression: \{ 'education\.status': 'verified'/)
  assert.match(meteor, /if \(error\?\.code === 11000\) fail\(\{ code: 'taken', message: EDUCATION_COPY\.taken \}\)/)
})

test('the school\'s day cap sends the rest to review; the day\'s global cap says try tomorrow', () => {
  const capped = startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: true, settings, counts: { domainToday: settings.perDomainPerDay }, now: NOW })
  assert.deepEqual([capped.ok, capped.kind, capped.reason], [true, 'review', 'domain-cap'])
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: true, settings, counts: { domainToday: settings.perDomainPerDay - 1 }, now: NOW }).kind, 'link')
  assert.equal(startCheck({ user: ana, email: 'ms.lee@dadeschools.net', attest: true, settings, counts: { globalToday: settings.perDayGlobal }, now: NOW }).code, 'busy')
})

test('the token: random, only its hash kept; once, 24 hours, this account only, with the confirmation', () => {
  const { token, tokenHash: stored } = newToken()
  assert.match(token, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(stored, tokenHash(token))
  assert.notEqual(newToken().token, token)
  assert.equal(TOKEN_MS, 24 * 3600_000)
  const record = { userId: 'ana', tokenHash: stored, emailHash: 'h', domain: 'dadeschools.net', track: 'k12', usedAt: null, expiresAt: new Date(NOW + TOKEN_MS - 1) }
  const ok = confirmCheck({ user: ana, record, attest: true, settings, now: NOW })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.education, { status: 'verified', track: 'k12', domain: 'dadeschools.net', emailHash: 'h', source: 'email-link', verifiedAt: NOW, expiresAt: NOW + 365 * DAY_MS, remindedAt: null, revokedReason: null })
  assert.equal(educationActive(ok.education, NOW), true)
  assert.equal(confirmCheck({ user: ana, record: { ...record, usedAt: new Date(NOW - 1) }, attest: true, settings, now: NOW }).code, 'used')
  assert.equal(confirmCheck({ user: ana, record: { ...record, expiresAt: new Date(NOW) }, attest: true, settings, now: NOW }).code, 'expired')
  assert.equal(confirmCheck({ user: { _id: 'ben' }, record, attest: true, settings, now: NOW }).code, 'wrong-user')
  assert.equal(confirmCheck({ user: ana, record, attest: false, settings, now: NOW }).code, 'attest')
  assert.equal(confirmCheck({ user: ana, record: null, attest: true, settings, now: NOW }).code, 'not-found')
  assert.equal(confirmCheck({ user: ana, record, attest: true, settings, takenBy: 'ben', now: NOW }).code, 'taken')
  // single use on the server: only the first confirm's conditional update wins
  const meteor = read('web/app/server/education/meteor.js')
  assert.match(meteor, /EducationVerifications\.updateAsync\(\{ _id: record\._id, usedAt: null \}, \{ \$set: \{ usedAt: new Date\(now\) \} \}\)/)
  assert.match(meteor, /createIndex\(\{ expiresAt: 1 \}, \{ expireAfterSeconds: 0 \}\)/, 'links expire from the database too')
  assert.match(meteor, /tokenHash: tokenHash\(token\)/, 'looked up by hash; the token itself is never stored')
})

test('Google: only a verified address in the school\'s own Workspace domain', () => {
  const google = { email: 'ms.lee@dadeschools.net', verified_email: true, hd: 'dadeschools.net' }
  const ok = signInCheck({ user: ana, provider: 'google', service: google, attest: true, settings, now: NOW })
  assert.equal(ok.ok, true)
  assert.deepEqual([ok.education.source, ok.education.track, ok.education.domain], ['google', 'k12', 'dadeschools.net'])
  assert.equal(signInCheck({ user: ana, provider: 'google', service: { ...google, verified_email: false }, attest: true, settings, now: NOW }).code, 'use-email-link')
  assert.equal(signInCheck({ user: ana, provider: 'google', service: { ...google, hd: undefined }, attest: true, settings, now: NOW }).code, 'use-email-link')
  assert.equal(signInCheck({ user: ana, provider: 'google', service: { ...google, hd: 'other.org' }, attest: true, settings, now: NOW }).code, 'use-email-link')
  assert.equal(signInCheck({ user: ana, provider: 'google', service: { email: 'x@stmarys-academy.org', verified_email: true, hd: 'stmarys-academy.org' }, attest: true, settings, now: NOW }).code, 'unrecognized')
  assert.equal(signInCheck({ user: ana, provider: 'google', service: { email: 'kid@students.dadeschools.net', verified_email: true, hd: 'students.dadeschools.net' }, attest: true, settings, now: NOW }).code, 'student')
  assert.equal(signInCheck({ user: ana, provider: 'google', service: google, attest: false, settings, now: NOW }).code, 'attest')
  assert.equal(signInCheck({ user: ana, provider: 'google', service: null, attest: true, settings, now: NOW }).code, 'no-sign-in')
})

test('Microsoft: only an address whose domain the tenant verified (xms_edov true) at a recognized school, never the consumer tenant', () => {
  const tenant = '11111111-2222-4333-8444-555555555555'
  const ms = { email: 'ms.lee@dadeschools.net', tid: tenant, xms_edov: true }
  const ok = signInCheck({ user: ana, provider: 'microsoft', service: ms, attest: true, settings, now: NOW })
  assert.deepEqual([ok.ok, ok.education.source], [true, 'microsoft'])
  assert.deepEqual([ok.domain, ok.track, ok.address], ['dadeschools.net', 'k12', 'ms.lee@dadeschools.net'])
  // xms_edov is Entra's "email domain owner verified": any company tenant has it. A domain Slatebox does
  // not list is no school, so it goes the request way, as with Google.
  const unlisted = signInCheck({ user: ana, provider: 'microsoft', service: { ...ms, email: 'ms.lee@stmarys-academy.org' }, attest: true, settings, now: NOW })
  assert.deepEqual([unlisted.ok, unlisted.code, unlisted.canRequest], [false, 'unrecognized', true])
  const company = signInCheck({ user: ana, provider: 'microsoft', service: { ...ms, email: 'it@contoso.com' }, attest: true, settings, now: NOW })
  assert.equal(company.code, 'unrecognized', 'a company tenant with a verified domain is not a school')
  for (const xms of [false, 'true', 1, undefined]) {
    assert.equal(signInCheck({ user: ana, provider: 'microsoft', service: { ...ms, xms_edov: xms }, attest: true, settings, now: NOW }).code, 'use-email-link', String(xms))
  }
  assert.equal(signInCheck({ user: ana, provider: 'microsoft', service: { ...ms, tid: MICROSOFT_CONSUMER_TENANT }, attest: true, settings, now: NOW }).code, 'use-email-link')
  assert.equal(MICROSOFT_CONSUMER_TENANT, '9188040d-6c67-4c5b-b112-36a304b66dad')
  assert.equal(signInCheck({ user: ana, provider: 'microsoft', service: { ...ms, email: '2027kid@dadeschools.net' }, attest: true, settings, now: NOW }).code, 'use-email-link', 'a numbered address goes the link and review way')
  assert.equal(signInCheck({ user: ana, provider: 'github', service: ms, attest: true, settings, now: NOW }).code, 'use-email-link')
  // the server reads the account's own linked sign-in, never a claim the page sends
  assert.match(read('web/app/server/education/meteor.js'), /user\?\.services\?\.\[provider\]/)
})

test('revoked by an administrator: no new link, no confirm, no sign-in, and the address does not move to another account', () => {
  const revoked = { ...ana, education: { status: 'revoked', emailHash: emailHash('ms.lee@dadeschools.net'), revokedReason: 'a student' } }
  assert.equal(startCheck({ user: revoked, email: 'ms.lee@dadeschools.net', attest: true, settings, now: NOW }).code, 'revoked')
  assert.equal(requestCheck({ user: revoked, input: { email: 'ms.lee@school.example', schoolName: 'X', website: 'x.example' }, attest: true, settings, now: NOW }).code, 'revoked')
  const service = { email: 'ms.lee@dadeschools.net', verified_email: true, hd: 'dadeschools.net' }
  assert.equal(signInCheck({ user: revoked, provider: 'google', service, attest: true, settings, now: NOW }).code, 'revoked')
  const record = { userId: 'ana', tokenHash: 't', emailHash: 'h', domain: 'dadeschools.net', track: 'k12', usedAt: null, expiresAt: NOW + 1000 }
  assert.equal(confirmCheck({ user: revoked, record, attest: true, settings, now: NOW }).code, 'revoked')
  assert.match(read('web/app/server/education/meteor.js'), /'education\.status': \{ \$in: \['verified', 'revoked'\] \}/)
})

test('school sign-in counts toward the school\'s and Cloud\'s day caps, like the link', () => {
  const meteor = read('web/app/server/education/meteor.js')
  const signIn = meteor.slice(meteor.indexOf('export async function educationSignIn'), meteor.indexOf('// ---------- Admin'))
  assert.match(signIn, /await counts\(answer\.domain, now\)/)
  assert.match(signIn, /globalToday >= \(settings\.perDayGlobal \?\? 500\)/)
  assert.match(signIn, /domainToday >= \(settings\.perDomainPerDay \?\? 20\)\) \{\n\s+await addReview\(user, \{[^}]*reason: 'domain-cap' \}/)
  assert.match(signIn, /EducationVerifications\.insertAsync\(\{[^}]*via: provider/)
})

test('Live reads the education record, and the education plan switched off turns it off there too', () => {
  const live = read('enterprise/server/live/meteor.js')
  assert.match(live, /const PERSON_FIELDS = \{[^}]*education: 1 \}/)
  assert.match(live, /if \(user\.education && \(await meterSettings\(\)\)\.education\?\.on === false\) delete user\.education/)
})

test('"My school isn\'t recognized": the request a person at Slatebox checks', () => {
  const ok = requestCheck({ user: ana, attest: true, settings, now: NOW, input: { email: 'ms.lee@stmarys-academy.org', schoolName: '  St Mary\'s   Academy ', website: 'stmarys-academy.org/about', country: 'us', track: 'k12', role: 'teacher' } })
  assert.deepEqual(ok, { ok: true, review: { address: 'ms.lee@stmarys-academy.org', domain: 'stmarys-academy.org', emailHash: emailHash('ms.lee@stmarys-academy.org'), schoolName: 'St Mary\'s Academy', website: 'https://stmarys-academy.org', country: 'US', track: 'k12', role: 'teacher' } })
  assert.equal(requestCheck({ user: ana, attest: true, settings, now: NOW, input: { email: 'ms.lee@stmarys-academy.org', schoolName: '', website: 'x.org' } }).code, 'school')
  assert.equal(requestCheck({ user: ana, attest: true, settings, now: NOW, input: { email: 'me@gmail.com', schoolName: 'X', website: 'x.org' } }).code, 'public-mail')
  assert.equal(requestCheck({ user: ana, attest: false, settings, now: NOW, input: { email: 'ms.lee@stmarys-academy.org', schoolName: 'X', website: 'x.org' } }).code, 'attest')
  assert.equal(requestCheck({ user: ana, attest: true, settings, now: NOW, input: { email: 'kid@pupils.stmarys-academy.org', schoolName: 'X', website: 'x.org' } }).code, 'student')
  assert.equal(requestCheck({ user: ana, attest: true, settings, now: NOW, input: { email: 'ms.lee@stmarys-academy.org', schoolName: 'X', website: 'x.org', role: 'hacker' } }).review.role, 'other')
})

test('renewal: refused while far from the date; open in the last 30 days and in the grace days', () => {
  const verified = (expiresAt) => ({ ...ana, education: { status: 'verified', expiresAt, emailHash: 'h' } })
  assert.equal(startCheck({ user: verified(NOW + 200 * DAY_MS), email: 'ms.lee@dadeschools.net', attest: true, settings, now: NOW }).code, 'already')
  assert.equal(startCheck({ user: verified(NOW + 20 * DAY_MS), email: 'ms.lee@dadeschools.net', attest: true, settings, now: NOW }).ok, true)
  assert.equal(startCheck({ user: verified(NOW - 5 * DAY_MS), email: 'ms.lee@dadeschools.net', attest: true, settings, now: NOW }).ok, true, 'in the grace days')
  assert.equal(startCheck({ user: { ...ana, education: { status: 'lapsed', expiresAt: NOW - 40 * DAY_MS } }, email: 'ms.lee@dadeschools.net', attest: true, settings, now: NOW }).ok, true)
})

test('the yearly step: one reminder 30 days before, then the lapse after the grace days', () => {
  const at = (days, extra = {}) => ({ status: 'verified', expiresAt: NOW + days * DAY_MS, ...extra })
  assert.equal(yearlyStep(at(31), settings, NOW), null)
  assert.equal(yearlyStep(at(30), settings, NOW), 'remind')
  assert.equal(yearlyStep(at(10, { remindedAt: NOW - DAY_MS }), settings, NOW), null, 'reminded once')
  assert.equal(yearlyStep(at(-13, { remindedAt: NOW - DAY_MS }), settings, NOW), null, 'in the grace days')
  assert.equal(yearlyStep(at(-14), settings, NOW), 'lapse')
  assert.equal(yearlyStep(at(-100, { status: 'revoked' }), settings, NOW), null)
  const meteor = read('web/app/server/education/meteor.js')
  assert.match(meteor, /\{ _id: user\._id, 'education\.status': 'verified', 'education\.remindedAt': null \}/, 'a reminder is sent once, even with two servers')
  assert.match(meteor, /\$set: \{ 'education\.status': 'lapsed' \}/)
  assert.match(meteor, /action: 'education\.lapsed'/)
})

test('the mail: the link, the reminder and a review not approved; no price, no payment', () => {
  const link = educationLinkMail({ firstName: 'Ana', url: 'https://app.slatebox.com/education/verify?token=abc', logoUrl: 'https://app.slatebox.com/brand/email-logo.png' })
  assert.match(link.text, /education\/verify\?token=abc/)
  assert.match(link.text, /24 hours/)
  const reminder = educationReminderMail({ firstName: 'Ana', renewsBy: new Date(NOW), url: 'https://app.slatebox.com/profile?tab=education', logoUrl: '' })
  assert.match(reminder.text, /December 3, 2026/)
  const no = educationDecisionMail({ firstName: 'Ana', url: 'https://app.slatebox.com/profile?tab=education', logoUrl: '' })
  for (const mail of [link, reminder, no]) {
    assert.doesNotMatch(`${mail.subject} ${mail.text}`, /\$|card details|upgrade|Get Pro|top up|\bAI\b/i)
  }
})

test('no pay links on the way: the page, the verify page and every method answer', () => {
  for (const path of ['web/app/imports/ui/components/profile/EducationPane.jsx', 'web/app/imports/ui/pages/EducationVerify.jsx', 'web/app/imports/api/education/methods.mjs', 'web/app/server/education/verify.mjs']) {
    const text = read(path)
    assert.doesNotMatch(text, /pay=|tab=credits&pay|Get Pro|topup|top-up|upgrade/i, path)
  }
})

test('a link opened while signed out comes back to finish after sign-in', () => {
  const token = 'A'.repeat(43)
  assert.equal(loginDestination(new URLSearchParams({ education: token })), `/education/verify?token=${token}`)
  assert.equal(loginDestination(new URLSearchParams({ education: '1' })), '/education/verify')
  assert.equal(loginDestination(new URLSearchParams({ education: '../admin' })), '/')
})

test('the wiring: Cloud only, the routes, the profile tab, the methods rate-limited, the old paths gone', () => {
  const meteor = read('web/app/server/education/meteor.js')
  assert.match(meteor, /export const educationHere = \(\) => Meteor\.settings\.public\?\.env !== 'selfhost' && meterOn\(\) === true/)
  assert.match(meteor, /throw new Meteor\.Error\('not-on-this-server', EDUCATION_COPY\.notHere\)/)
  assert.match(meteor, /DDPRateLimiter\.addRule/)
  assert.match(read('web/app/server/main.js'), /import '\.\/education\/meteor'/)
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/education\/verify" element=\{<EducationVerify \/>\} \/>/)
  assert.match(routes, /<Route path="\/admin\/education" element=\{<PrivateRoute><AdminRoute><AdminEducation \/><\/AdminRoute><\/PrivateRoute>\} \/>/)
  const profile = read('web/app/imports/ui/pages/Profile.jsx')
  assert.match(profile, /education: 'education'/)
  assert.match(profile, /<EducationPane \/>/)
  assert.match(profile, /data-education-badge/)
  assert.doesNotMatch(profile, /requestEducationCertification|isEducationCertified/)
  const publications = read('web/app/server/publications.js')
  assert.match(publications, /'education\.status': 1/)
  assert.doesNotMatch(publications, /'education\.emailHash'|education: 1/, 'the hash never goes to the page')
  for (const path of ['web/app/imports/ui/Main.jsx', 'web/app/imports/ui/pages/Team.jsx', 'web/app/imports/ui/pages/TeamSettings.jsx', 'web/app/imports/ui/components/teams/CreateOrganization.jsx', 'web/app/imports/ui/components/teams/ManageOrganization.jsx']) {
    const text = read(path)
    assert.match(text, /educationActive\(/, path)
    assert.doesNotMatch(text, /isEducationCertified|isEducationInstitution/, path)
  }
  const pane = read('web/app/imports/ui/components/profile/EducationPane.jsx')
  assert.match(pane, /W\.students/)
  assert.match(read('web/app/imports/api/education/methods.mjs'), /At 13 and over, sign in with your school Google or Microsoft account/)
})
