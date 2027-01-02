// Slatebox for schools (imports/api/common/education.mjs): Share to Classroom's link, the sign-in scope
// sets (students get openid, email and profile only), the plain screens for a school that has not
// approved Slatebox (Google access_not_configured, Microsoft admin approval), and the Integrations page's
// Education category (only what works today).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/education.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  CLASSROOM_SHARE, CLASSROOM_WORDS, GOOGLE_INTEGRATION_SCOPES, SCHOOL_WORDS, SIGN_IN_SCOPES, allowlistFor, classroomShareUrl, educationTiles,
  googleScopesFor, itMessage, microsoftAdminConsentUrl, readSchoolsPage, schoolRedirectFor, schoolSignInProblem, slateClassroomLink,
} from '../web/app/imports/api/common/education.mjs'
import { PROVIDERS } from '../web/app/imports/api/common/social-signin.mjs'
import { googleAuthorizeUrl, microsoftConnectUrl } from '../web/app/imports/api/common/signin-methods.mjs'
import { MICROSOFT_SCOPE } from '../web/app/imports/api/common/microsoft-signin.mjs'
import { GOOGLE_SCOPES } from '../enterprise/server/google/google.mjs'
import { MIN_RETENTION_DAYS } from '../web/app/server/attestations/core.mjs'
import { KEEP_DAYS } from '../web/app/server/email/outbox.mjs'
import { retentionDays as auditDays } from '../web/app/server/audit/events.mjs'
import { CATEGORIES, buildTiles, findTile, moreTiles, tabTiles } from '../enterprise/common/integrations-overview.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ORIGIN = 'https://app.slatebox.com'
const MS_ID = '1b2c3d4e-0000-4abc-8def-0123456789ab'
const GOOGLE_ID = '1021091009743-abc123.apps.googleusercontent.com'

// ---------- Share to Classroom ----------

test('a slate\'s Classroom link: only an unlisted or public link with its access key', () => {
  assert.equal(slateClassroomLink({ visibility: 'unlisted', grant: { type: 'unlisted', accessKey: 'AbC123_-x' }, origin: ORIGIN }), 'https://app.slatebox.com/canvas/AbC123_-x')
  assert.equal(slateClassroomLink({ visibility: 'public', grant: { type: 'public', accessKey: 'k9k9k9' }, origin: 'https://class.example.edu/' }), 'https://class.example.edu/canvas/k9k9k9')
  assert.equal(slateClassroomLink({ visibility: 'private', grant: { type: 'private', accessKey: 'k9k9k9' }, origin: ORIGIN }), null, 'a private slate has no link a student can open')
  assert.equal(slateClassroomLink({ visibility: 'unlisted', grant: null, origin: ORIGIN }), null, 'no link made yet')
  assert.equal(slateClassroomLink({ visibility: 'unlisted', grant: { type: 'public', accessKey: 'k9k9k9' }, origin: ORIGIN }), null, 'a grant of another kind')
  assert.equal(slateClassroomLink({ visibility: 'unlisted', grant: { type: 'unlisted', accessKey: '../x?y' }, origin: ORIGIN }), null, 'an odd key')
  assert.equal(slateClassroomLink({ visibility: 'unlisted', grant: { type: 'unlisted', accessKey: 'k9k9k9' }, origin: 'javascript:alert(1)' }), null)
})

test('the Classroom share address: classroom.google.com/share with the link and title, URL-encoded', () => {
  const href = classroomShareUrl({ link: 'https://app.slatebox.com/canvas/AbC123', title: '  Photosynthesis & the  "light" reactions ' })
  const url = new URL(href)
  assert.equal(`${url.origin}${url.pathname}`, CLASSROOM_SHARE)
  assert.equal(CLASSROOM_SHARE, 'https://classroom.google.com/share')
  assert.deepEqual([...url.searchParams.keys()], ['url', 'title'])
  assert.equal(url.searchParams.get('url'), 'https://app.slatebox.com/canvas/AbC123')
  assert.equal(url.searchParams.get('title'), 'Photosynthesis & the "light" reactions')
  assert.match(href, /url=https%3A%2F%2Fapp\.slatebox\.com%2Fcanvas%2FAbC123/)
  assert.doesNotMatch(href, /[ "]/, 'nothing left unencoded')
  assert.equal(new URL(classroomShareUrl({ link: 'https://app.slatebox.com/canvas/k', title: 'x'.repeat(500) })).searchParams.get('title').length, 200)
  assert.deepEqual([...new URL(classroomShareUrl({ link: 'https://app.slatebox.com/canvas/k' })).searchParams.keys()], ['url'], 'no empty title')
})

test('the Classroom share address never carries who is sharing (user ids, emails, query or fragment)', () => {
  const href = classroomShareUrl({ link: 'https://app.slatebox.com/canvas/AbC123?userId=u_42&email=ann%40school.edu#me', title: 'Cells' })
  const url = new URL(href)
  assert.equal(url.searchParams.get('url'), 'https://app.slatebox.com/canvas/AbC123')
  assert.doesNotMatch(decodeURIComponent(href), /userId|u_42|ann@school\.edu|email|#me/)
  assert.equal(classroomShareUrl({ link: 'https://ann:secret@app.slatebox.com/canvas/k' }), null, 'no credentials in a link')
  assert.equal(classroomShareUrl({ link: 'javascript:alert(1)' }), null)
  assert.equal(classroomShareUrl({ link: '' }), null)
  assert.equal(classroomShareUrl({}), null)
})

test('the Share dialog offers Share to Classroom only with a link a student can open, else says how to make one', () => {
  const src = read('web/app/imports/ui/components/slate/SlateSharing.jsx')
  assert.match(src, /slateClassroomLink\(\{ visibility, grant: link, origin: window\.location\.origin \}\)/)
  assert.match(src, /classroomShareUrl\(\{ link: classLink, title: slate\?\.options\?\.name/)
  assert.match(src, /classroomUrl \? <>/, 'the button only with an address')
  assert.match(src, /href=\{classroomUrl\} target="_blank" rel="noopener noreferrer" data-share-classroom=""/, 'a plain link in a new tab')
  assert.match(src, /CLASSROOM_WORDS\.needsLink/, 'no link yet: how to make one')
  assert.doesNotMatch(src, /apis\.google\.com|platform\.js|g-sharetoclassroom|gapi/, 'no Google script on the page')
  assert.match(CLASSROOM_WORDS.needsLink, /Unlisted.*Create link.*Public.*Make public/)
})

// ---------- Sign-in scopes ----------

test('sign-in asks Google and Microsoft for exactly openid, email and profile', () => {
  assert.deepEqual([...SIGN_IN_SCOPES], ['openid', 'email', 'profile'])
  assert.deepEqual(PROVIDERS.google.scopes, ['openid', 'email', 'profile'])
  assert.deepEqual(PROVIDERS.microsoft.scopes, ['openid', 'email', 'profile'])
  assert.deepEqual(googleScopesFor(), ['openid', 'email', 'profile'])
  assert.deepEqual(googleScopesFor('signIn'), ['openid', 'email', 'profile'])
  assert.deepEqual(MICROSOFT_SCOPE.split(' ').sort(), ['email', 'openid', 'profile'])
  // Connected sign-ins (Profile) ask the same
  const google = new URL(googleAuthorizeUrl({ clientId: GOOGLE_ID, redirectUri: `${ORIGIN}/_oauth/google`, state: 's' }))
  assert.deepEqual(google.searchParams.get('scope').split(' ').sort(), ['email', 'openid', 'profile'])
  assert.equal(google.searchParams.get('access_type'), null, 'no offline access at sign-in')
  const ms = new URL(microsoftConnectUrl({ clientId: MS_ID, redirectUri: `${ORIGIN}/_oauth/microsoft`, state: 's' }))
  assert.deepEqual(ms.searchParams.get('scope').split(' ').sort(), ['email', 'openid', 'profile'])
})

test('wider Google access (drive.file) only when a person connects the Google integration', () => {
  assert.deepEqual(googleScopesFor('integration'), ['https://www.googleapis.com/auth/drive.file'])
  assert.deepEqual([...GOOGLE_INTEGRATION_SCOPES], [...GOOGLE_SCOPES], 'the same set the Drive connector asks for')
  for (const scope of SIGN_IN_SCOPES) assert.ok(!GOOGLE_INTEGRATION_SCOPES.includes(scope))
  // the sign-in button passes the provider's scopes and nothing else
  const client = read('web/app/imports/api/client/social-signin.js')
  assert.match(client, /requestPermissions: provider\.scopes,/)
  assert.doesNotMatch(client, /googleapis\.com\/auth|requestOfflineToken|forceApprovalPrompt/)
  // the Drive connector's consent is its own popup, never added to sign-in's grant
  const drive = read('enterprise/client/google.js')
  assert.match(drive, /scope: DRIVE_FILE,/)
  assert.match(drive, /include_granted_scopes: false/)
})

// ---------- A school that has not approved Slatebox ----------

test('Google\'s access_not_configured and admin_policy_enforced are the school screen; other errors are not', () => {
  assert.equal(schoolSignInProblem('google', { error: 'access_not_configured' }), 'google')
  assert.equal(schoolSignInProblem('google', { error: 'ACCESS_NOT_CONFIGURED' }), 'google')
  assert.equal(schoolSignInProblem('google', { error: 'access_denied', error_subtype: 'access_not_configured' }), 'google')
  assert.equal(schoolSignInProblem('google', { error: 'admin_policy_enforced' }), 'google')
  assert.equal(schoolSignInProblem('google', { error: 'access_denied' }), null, 'a person who pressed Cancel')
  assert.equal(schoolSignInProblem('google', { error: 'redirect_uri_mismatch' }), null)
  assert.equal(schoolSignInProblem('google', {}), null)
  assert.equal(schoolSignInProblem('google', null), null)
})

test('Microsoft\'s admin-approval codes are the school screen; a cancel or another error is not', () => {
  assert.equal(schoolSignInProblem('microsoft', { error: 'access_denied', error_description: 'AADSTS90094: Admin consent is required for the permissions requested by this application.' }), 'microsoft')
  assert.equal(schoolSignInProblem('microsoft', { error: 'invalid_client', error_description: 'AADSTS65001: The user or administrator has not consented to use the application.' }), 'microsoft')
  assert.equal(schoolSignInProblem('microsoft', { error: 'access_denied', error_description: 'AADSTS90095: Admin consent is required ... request approval.' }), 'microsoft')
  assert.equal(schoolSignInProblem('microsoft', { error: 'access_denied', error_codes: '90094' }), 'microsoft')
  assert.equal(schoolSignInProblem('microsoft', { error: 'consent_required' }), 'microsoft')
  assert.equal(schoolSignInProblem('microsoft', { error: 'access_denied', error_subcode: 'cancel', error_description: 'AADSTS65004: User declined to consent.' }), null, 'a person who declined')
  assert.equal(schoolSignInProblem('microsoft', { error: 'invalid_request', error_description: 'AADSTS900144: The request body must contain client_id' }), null)
  assert.equal(schoolSignInProblem('github', { error: 'access_not_configured' }), null, 'only Google and Microsoft')
})

test('/_oauth/<service> sends a school answer to /schools, and leaves sign-in (a code) to Meteor', () => {
  assert.equal(schoolRedirectFor('google', { error: 'access_not_configured', state: 'x' }), '/schools?problem=google')
  assert.equal(schoolRedirectFor('microsoft', { error: 'access_denied', error_description: 'AADSTS90094: x' }), '/schools?problem=microsoft')
  assert.equal(schoolRedirectFor('microsoft', { admin_consent: 'True', tenant: 't' }), '/schools?approved=microsoft')
  assert.equal(schoolRedirectFor('microsoft', { admin_consent: 'False', error: 'access_denied' }), '/schools?problem=microsoft')
  // Microsoft's own example of a refusal says admin_consent=True beside its error (v2-admin-consent, read 2026-12-22)
  assert.equal(schoolRedirectFor('microsoft', { admin_consent: 'True', error: 'consent_required', error_description: 'AADSTS65004: The resource owner or authorization server denied the request.' }), '/schools?problem=microsoft')
  assert.equal(schoolRedirectFor('google', { code: 'abc', state: 'x' }), null, 'a sign-in goes on to Meteor')
  assert.equal(schoolRedirectFor('microsoft', { code: 'abc', admin_consent: 'True' }), null)
  assert.equal(schoolRedirectFor('google', { error: 'access_denied' }), null, 'a cancel goes on to Meteor')
  assert.equal(schoolRedirectFor('microsoft', { error: 'access_denied', error_description: 'The admin canceled the request' }), '/schools?problem=microsoft', 'an admin who declines admin consent (no state)')
  assert.equal(schoolRedirectFor('microsoft', { error: 'access_denied', state: 'x' }), null, 'a Microsoft cancel goes on to Meteor')
  // the server hook: raw handlers (before Meteor's oauth), GET only, a fixed path, never the provider's words
  const hook = read('web/app/server/social-signin/school-answers.js')
  assert.match(hook, /WebApp\.rawHandlers\.use\(`\/_oauth\/\$\{service\}`/)
  assert.match(hook, /req\.method !== 'GET'\) return next\(\)/)
  assert.match(read('web/app/server/social-signin/meteor.js'), /import '\.\/school-answers'/)
})

test('the /schools page reads only known problems', () => {
  assert.deepEqual(readSchoolsPage('?problem=google'), { problem: 'google', approved: null })
  assert.deepEqual(readSchoolsPage('problem=microsoft'), { problem: 'microsoft', approved: null })
  assert.deepEqual(readSchoolsPage('?approved=microsoft'), { problem: null, approved: 'microsoft' })
  assert.deepEqual(readSchoolsPage('?problem=<script>&approved=google'), { problem: null, approved: null })
  assert.deepEqual(readSchoolsPage(''), { problem: null, approved: null })
})

test('the message for IT: Google Admin steps to mark Slatebox Trusted, with the client id when known', () => {
  const text = itMessage('google', { clientId: GOOGLE_ID, origin: ORIGIN })
  assert.match(text, /access_not_configured/)
  assert.match(text, /Security > Access and data control > API controls > Manage Third-Party App Access/)
  assert.match(text, /Configure new app/)
  assert.match(text, new RegExp(GOOGLE_ID.replace(/\./g, '\\.')))
  assert.match(text, /Trusted/)
  assert.match(text, /openid, email, profile/)
  assert.match(text, /https:\/\/app\.slatebox\.com\/schools/)
  assert.doesNotMatch(itMessage('google', { clientId: 'not a client id' }), /not a client id/, 'only a real client id')
  assert.match(itMessage('google', {}), /search for Slatebox/)
  assert.match(SCHOOL_WORDS.google.title, /school needs to approve Slatebox/)
})

test('the message for IT: Microsoft admin consent link, for signing in only', () => {
  const consent = microsoftAdminConsentUrl({ clientId: MS_ID, origin: ORIGIN })
  const url = new URL(consent)
  // Restated 2026-12-22: the v2 address names what is asked. The older one asks for everything the app lists.
  assert.equal(`${url.origin}${url.pathname}`, 'https://login.microsoftonline.com/organizations/v2.0/adminconsent')
  assert.equal(url.searchParams.get('scope'), 'openid email profile')
  assert.equal(url.searchParams.get('scope'), MICROSOFT_SCOPE, 'what Continue with Microsoft asks for, and nothing else')
  assert.deepEqual([...url.searchParams.keys()].sort(), ['client_id', 'redirect_uri', 'scope'])
  assert.equal(url.searchParams.get('client_id'), MS_ID)
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.slatebox.com/_oauth/microsoft', 'the redirect the app already registers')
  assert.equal(microsoftAdminConsentUrl({ clientId: 'nope', origin: ORIGIN }), null)
  const text = itMessage('microsoft', { clientId: MS_ID, origin: ORIGIN })
  assert.ok(text.includes(consent))
  assert.match(text, /Consent on behalf of your organization/)
  // Entra's own "Grant admin consent" approves everything the app lists, so no school is sent there
  for (const t of [text, itMessage('microsoft', {}), read('docs/education/school-it-allowlist.md'), read('web/app/imports/ui/pages/Schools.jsx')]) {
    assert.doesNotMatch(t, /Grant admin consent|Enterprise applications/i)
    assert.doesNotMatch(t, /(organizations|common)\/adminconsent|\.default|user_impersonation/)
  }
  assert.match(itMessage('microsoft', {}), /Consent on behalf of your organization/, 'no client id: the sign-in way')
  assert.equal(itMessage('github'), '')
  for (const t of [text, itMessage('google', { clientId: GOOGLE_ID })]) assert.doesNotMatch(t, /\bcolour|organisation|licence\b/i, 'US spelling')
})

test('the sites to allow: the app, its relay, Cloud files, video, sign-in and Classroom', () => {
  const cloud = allowlistFor({ origin: ORIGIN, wsUrl: 'wss://collab.slatebox.com', videoUrl: 'https://slatebox.daily.co' }).map((r) => r.host)
  assert.deepEqual(cloud, ['app.slatebox.com', 'collab.slatebox.com', 'files.slatebox.com', 'slatebox.daily.co', 'accounts.google.com', 'login.microsoftonline.com', 'classroom.google.com'])
  const self = allowlistFor({ origin: 'https://boards.school.edu', wsUrl: 'wss://boards.school.edu/live' }).map((r) => r.host)
  assert.deepEqual(self, ['boards.school.edu', 'accounts.google.com', 'login.microsoftonline.com', 'classroom.google.com'], 'a self-hosted server: its own host carries the relay')
})

test('the /schools page is public, and the sign-in buttons point there', () => {
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/schools" element=\{<Schools \/>\} \/>/, 'no sign-in needed')
  const page = read('web/app/imports/ui/pages/Schools.jsx')
  assert.match(page, /readSchoolsPage\(location\.search\)/)
  assert.match(page, /Copy message for IT/)
  assert.match(page, /13 and over/)
  assert.match(page, /No ads/)
  assert.match(page, /never use student content or data to train/)
  assert.match(page, /A student never has to pay to use it/)
  const buttons = read('web/app/imports/ui/social/SocialSignIn.jsx')
  assert.match(buttons, /to="\/schools"/)
})

// ---------- The Integrations page's Education category ----------

const eduOf = (model) => model.tiles.filter((t) => t.category === 'education')

test('Education is a page category, and its tiles are only what works here', () => {
  assert.ok(CATEGORIES.some((c) => c.id === 'education' && c.label === 'Education'))
  // nothing set up: Share to Classroom only (it needs no setup)
  assert.deepEqual(eduOf(buildTiles({ education: { signIn: [] } })).map((t) => t.id), ['edu:classroom'])
  // no education input at all: no Education tiles (older callers unchanged)
  assert.deepEqual(eduOf(buildTiles({})), [])
  // Google and Microsoft sign-in set up, Google on: all four
  const model = buildTiles({ education: { signIn: ['google', 'github', 'microsoft'] }, google: { enabled: true, configured: true } })
  assert.deepEqual(eduOf(model).map((t) => t.id).sort(), ['edu:classroom', 'edu:google-drive', 'edu:google-signin', 'edu:microsoft-signin'])
  // Google switched on but not set up here: no Drive tile in Education
  const unset = buildTiles({ education: { signIn: ['google'] }, google: { enabled: true, configured: false }, isAdmin: true })
  assert.ok(!eduOf(unset).some((t) => t.id === 'edu:google-drive'))
})

test('every Education tile has a real action, counts as no connection and needs no attention', () => {
  const model = buildTiles({ education: { signIn: ['google', 'microsoft'] }, google: { enabled: true, configured: true } })
  for (const t of eduOf(model)) {
    assert.equal(t.status, 'available', t.id)
    assert.ok(t.primaryAction && t.primaryAction.label, `${t.id} has an action`)
    if (t.primaryAction.kind === 'href') assert.match(t.primaryAction.href, /^\/schools#(google|microsoft|classroom)$/)
    else {
      assert.equal(t.primaryAction.kind, 'tile')
      assert.ok(findTile(model.tiles, t.primaryAction.tile), `${t.id} opens a tile that exists`)
    }
    assert.doesNotMatch(`${t.name} ${t.job} ${t.primaryAction.label}`, /coming soon|\bAI\b/i, t.id)
  }
  assert.equal(model.counts.connected, 0)
  assert.equal(model.attention.length, 0)
  const browse = tabTiles(model.tiles, 'browse')
  assert.ok(browse.some((g) => g.category === 'education' && g.label === 'Education' && g.tiles.length === 4))
  assert.ok(moreTiles(model.tiles, 'connected').some((g) => g.category === 'education'))
  assert.ok(!moreTiles(model.tiles, 'agents').some((g) => g.category === 'education'), 'not an agent to connect')
  assert.deepEqual(tabTiles(model.tiles, 'browse', { q: 'classroom' }).flatMap((g) => g.tiles.map((t) => t.id)), ['edu:classroom'])
})

test('the sign-in tiles say what sign-in asks for; the data drives the cards', () => {
  const [google] = educationTiles({ signIn: ['google'] })
  assert.match(google.job, /openid, email, profile only/)
  assert.deepEqual(educationTiles({ signIn: ['microsoft'] }).map((t) => t.id), ['edu:microsoft-signin', 'edu:classroom'])
  assert.deepEqual(educationTiles({}).map((t) => t.id), ['edu:classroom'])
  const page = read('enterprise/client/IntegrationsPage.jsx')
  assert.match(page, /education: \{ signIn:/)
  assert.match(page, /action\.kind === 'href'\) return navigate\(action\.href\)/)
  assert.match(page, /if \(tile\.action\) return act\(tile\)/, 'a tile\'s body runs its action (no empty sheet)')
})

// ---------- Docs ----------

test('the school docs are there: student privacy, the DPA draft and the IT guide', () => {
  const privacy = read('docs/education/student-privacy.md')
  for (const words of [/No ads/i, /never sell/i, /train/i, /buy anything|purchases/i, /Subprocessors/i, /Deepgram/, /delet/i]) assert.match(privacy, words)
  const dpa = read('docs/education/dpa-template.md')
  assert.match(dpa, /Draft, under legal review/)
  // only what is true: the live database's disk is not encrypted, so neither page may promise encryption at rest (2026-12-23)
  for (const page of [privacy, dpa]) {
    const words = page.replace(/\s+/g, ' ')
    assert.match(words, /disk that holds (our|the Service's) live database is not encrypted/)
    assert.doesNotMatch(words, /data is encrypted at rest|transit and at rest/)
    // the storage company encrypts the regular backups, which roll off; copies made by hand are not on that schedule, and some are not encrypted
    assert.match(words, /regular backups (are )?encrypted by the company that stores them/)
    assert.match(words, /some copies of the database that (we|Provider) made by hand are not encrypted either/)
    assert.match(words, /regular backups roll off within a further 30 days/i)
    assert.match(words, /made by hand, such as those from (our|its) server move in October 2026, (are not on that schedule|which do not roll off on that schedule)/)
    assert.doesNotMatch(words, /[Bb]ackups are encrypted\.|encrypted backups|(?<![Rr]egular )backups roll off/)
  }
  // the list of companies (Exhibit A of the agreement is this list): Cloudflare carries the traffic, and also stores a full copy of the database
  const row = (first) => privacy.split('\n').filter((line) => line.startsWith(`| ${first} |`))
  assert.deepEqual(row('Cloudflare (R2)'), ['| Cloudflare (R2) | Stores our regular database backups, encrypted | A full copy of the database, kept 30 days | Always |'])
  assert.deepEqual(row('Cloudflare'), ['| Cloudflare | Network, security and delivery for app.slatebox.com | All traffic, in transit | Always |'])
  // what the searches and the picture maker receive, and that no student account reaches them (classroom/outside-search.mjs)
  for (const first of ['The Noun Project', 'Google (picture search, until December 31, 2026)', 'Art Institute of Chicago, The Metropolitan Museum of Art', 'Cleveland Museum of Art', 'Stability AI']) assert.match(row(first).join(), /; never for student accounts \|$/, first)
  assert.match(privacy.replace(/\s+/g, ' '), /search for icons and pictures, or make pictures, are the exception: they receive only the words searched for or the description, and handle them under their own public terms\./)
  const said = privacy.replace(/\s+/g, ' ')
  assert.match(said, /When a teacher searches for a picture, in the search box or by asking in the chat, our server sends those words to the Art Institute of Chicago, the Cleveland Museum of Art and The Metropolitan Museum of Art\. They go as the teacher typed them, or in the plural \("dogs" for "dog"\), up to three words\. We do not add the teacher's name or account\./)
  assert.match(said, /with pictures, the words for the things in it, or their plural, up to three for each, go to the Art Institute of Chicago and The Metropolitan Museum of Art\. .* no words of theirs go to these museums\./)
  assert.match(dpa, /The current list is in \[Student privacy\]\(student-privacy\.md#subprocessors\)/)
  for (const page of [privacy, dpa]) {
    const words = page.replace(/\s+/g, ' ')
    assert.match(words, /regular backups (are )?encrypted by the company that stores them(, Cloudflare\.| \(Cloudflare\),)/)
    // nothing logs who looks at the data (2026-12-23), so neither page may say so
    assert.doesNotMatch(words, /limited and logged|logging of access|access (is|are) logged|access logs?\b/i)
  }
  // what stays when a student's account is deleted (roster/student-removal.mjs, attestations/store.mjs, learn/meteor.js, audit/meteor.js
  // personLabel), and who can delete one (methods/users.js: nobody who is in a team), 2026-12-23
  for (const page of [privacy, dpa]) {
    const words = page.replace(/\s+/g, ' ')
    assert.match(words, /stay (in the live Service )?after a student's account is deleted/)
    assert.match(words, /what the student added to slates that belong to someone else, their comments with their name included;/)
    assert.match(words, /the record of a version the student signed off, or changed before someone signed it off/)
    assert.match(words, /keeps their name(,)? for the slate's team( only,)? for 24 months after the sign-off/)
    assert.match(words, /training reports made for a course, which name everyone in the team, also those who did not take it, and reports on a group exercise, which name who took part;/)
    assert.match(words, /notices to other people that name the student, such as "Sam P joined your slate";/)
    // email/outbox.mjs: every copy sent to an address of theirs goes with the account (account-goes-with-mail.test.mjs)
    assert.match(words, /copies of emails (we|that Provider) sent to other people that name the student, for 90 days/)
    assert.match(words, /address, subject and text (are )?stored encrypted;/)
    assert.match(words, /the team's activity log, which names who did what, for (a|one) year\./)
    // certificates and badges go with the account from this release (owner, 2026-12-23: learn/certificates.mjs eraseLearner),
    // and the ones of accounts deleted before stay (nothing touches them)
    assert.doesNotMatch(words, /course certificates the student earned, with the name on them;/)
    assert.match(words, /[Cc]ourse certificates and badges (a|the) student earned are deleted with (their|the) account/)
    assert.match(words, /check link then says only that it no longer exists, with no name, and anyone who checks a downloaded badge is told that it was revoked\./)
    assert.doesNotMatch(words, /shows as revoked/, 'the downloaded picture itself never changes')
    assert.match(words, /Certificates of students whose accounts were deleted before (we added this|this was added), in December 2026, stay, with the name on them\./)
  }
  assert.match(read('web/app/server/roster/student-removal.mjs'), /await eraseCertificatesOf\(userId\)/)
  assert.match(dpa.replace(/\s+/g, ' '), /which names who did what, for one year\. \[Under review\.\]/)
  assert.equal(MIN_RETENTION_DAYS, 730, 'the 24 months on both pages')
  assert.equal(KEEP_DAYS, 90, 'the 90 days of email copies on both pages')
  assert.equal(auditDays({ cloud: true }), 365, 'the year on both pages')
  const plain = privacy.replace(/\s+/g, ' ')
  assert.doesNotMatch(plain, /their whole account, in the app/)
  // records of accounts deleted before byStudent (attestations/core.mjs) cannot be marked any more
  assert.match(plain, /Everyone else reads "A student", or only how many people made changes\. On a version signed off by a student whose account was deleted before we added this, in December 2026, others may still see the name;/)
  assert.match(plain, /Someone who is in no team and no class can delete their whole account in the app\. For a student in a class, the teacher or the school does it, or we do when the school asks\./)
  assert.match(read('web/app/server/methods/users.js'), /if \(!user \|\| user\.orgId \|\| activeMemberships\(user\)\.length\) return false/)
  const it = read('docs/education/school-it-allowlist.md')
  for (const words of [/app\.slatebox\.com/, /collab\.slatebox\.com/, /files\.slatebox\.com/, /Manage Third-Party App Access/, /Trusted/, /under 18/i, /adminconsent/]) assert.match(it, words)
})
