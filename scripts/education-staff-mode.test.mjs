// Classes in the menu, the way in to free Pro for teachers, and Slatebox staff's educator mode (owner,
// 2026-12-05). Pure rules (classroom-scope.mjs, staff-mode.mjs), the action over a fake education service, and
// the server and page wiring read from source.
// Run: node --test scripts/education-staff-mode.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CLASSES_NAV_REASONS, classesNavShown } from '../web/app/imports/api/education/classroom-scope.mjs'
import { DAY_MS, EDUCATION_SOURCES, educationActive, educatorSummary } from '../web/app/imports/api/education/entitlement.mjs'
import { EDUCATION_METHODS, TEACH_ENTRY } from '../web/app/imports/api/education/methods.mjs'
import { STAFF_SOURCE, STAFF_WORDS, isStaffMode, staffModeChange, staffModeEligible, staffModeLapsed, staffModeRevert, staffRecord } from '../web/app/imports/api/education/staff-mode.mjs'
import { teamPool } from '../web/app/server/metering/pool.mjs'
import { billableMember } from '../web/app/server/business-billing.mjs'
import { AUDIT_ACTIONS, buildEntry } from '../web/app/server/audit/events.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { matchTeach } from '../web/app/imports/api/common/chat-intents/education.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 11, 5)
const staffer = (over = {}) => ({ _id: 'tim', emails: [{ address: 'tim@slatebox.com', verified: true }], ...over })
const schoolRecord = { status: 'verified', track: 'higher-ed', domain: 'umn.edu', emailHash: 'h1', source: 'email-link', verifiedAt: NOW - DAY_MS, expiresAt: NOW + 300 * DAY_MS, revokedReason: null }

// ---------- Classes in the menu ----------

test('Classes shows for an educator, a school address, a class team and a co-teacher; never a student, a guest or a room host alone', () => {
  assert.deepEqual([...CLASSES_NAV_REASONS], ['educator', 'school-email', 'class-team'])
  for (const reason of ['educator', 'school-email', 'class-team']) assert.equal(classesNavShown({ reason }), true, reason)
  assert.equal(classesNavShown({ coTeacher: true }), true, 'a rostered co-teacher')
  assert.equal(classesNavShown({ reason: 'classroom-mode' }), false, 'hosting a classroom room is not teaching a class')
  assert.equal(classesNavShown({ reason: null }), false, 'a developer with no school, no class')
  assert.equal(classesNavShown(), false)
  for (const reason of ['educator', 'school-email', 'class-team']) {
    assert.equal(classesNavShown({ reason, student: true }), false, `a student (${reason}) has their own class view`)
    assert.equal(classesNavShown({ reason, guest: true }), false, `a guest (${reason})`)
  }
  assert.equal(classesNavShown({ coTeacher: true, student: true }), false)
  assert.equal(classesNavShown({ coTeacher: 'yes' }), false, 'only true counts')
})

test('the menu reads the same server answer Share to Classroom does, and the server works out classes', () => {
  const main = read('web/app/imports/ui/Main.jsx')
  assert.match(main, /title: 'Classes',\s+path: '\/classes',\s+icon: <CastForEducationOutlinedIcon \/>,\s+show: showClasses,/)
  assert.match(main, /EDUCATION_METHODS\.classroomHint/)
  assert.match(main, /classesNavShown\(\{ guest: !signedIn, student, reason: teaching \? 'educator' : classesHint\?\.reason, coTeacher: classesHint\?\.classes === true \}\)/)
  // right under My slates: the same one list is the drawer, the canvas menu and the phone menu
  assert.ok(main.indexOf("title: 'Classes'") > main.indexOf("title: 'My slates'") && main.indexOf("title: 'Classes'") < main.indexOf("title: 'Projects'"))
  const server = read('web/app/server/education/meteor.js')
  const hint = server.slice(server.indexOf('export async function classroomHint('), server.indexOf('export async function educationStaffMode('))
  assert.match(hint, /teams: 1/)
  assert.match(hint, /m\?\.role === 'coteacher' && m\.disabled !== true/)
  assert.match(hint, /classesNavShown\(\{ guest: !member, student, reason, coTeacher \}\)/)
  assert.match(hint, /return \{ show: Boolean\(reason\), reason, classes \}/)
})

// ---------- The way in to free Pro for teachers ----------

test('a signed-in person finds free Pro for teachers in one click: the account menu, the Get Pro sheet, Ask Slatebox', () => {
  assert.equal(TEACH_ENTRY.path, '/profile?tab=education')
  const menu = read('web/app/imports/ui/components/AccountMenu.jsx')
  assert.match(menu, /const offerTeach = !guest && metered\(\) && !isStudentAccount\(user\) && !teaching/)
  assert.match(menu, /\{offerTeach && <MenuItem onClick=\{go\(\(\) => navigate\(TEACH_ENTRY\.path\)\)\} data-account-teach="">/)
  assert.equal(TEACH_ENTRY.menu, 'I teach: free Pro')
  const sheet = read('web/app/imports/ui/components/billing/pay/ProPane.jsx')
  assert.match(sheet, /\{!guest && \(\s+<Typography[^>]*data-pay-teach="">/)
  assert.match(sheet, /href=\{TEACH_ENTRY\.path\}/)
  assert.equal(TEACH_ENTRY.sheet, 'Teacher or school staff? Verify your school email')
})

test('Ask Slatebox: "I\'m a teacher" answers with the Free for teachers card; a request to make something never does', () => {
  for (const said of ['I\'m a teacher', 'i am a 5th grade teacher', 'I teach at Lincoln High', 'Is Slatebox free for teachers?', 'teacher discount', 'please verify my school email', 'Hey Slatebox, I\'m a teacher']) {
    const found = matchChatIntent(said)
    assert.equal(found?.intent, 'education.teach', said)
    assert.deepEqual([found.card, found.actionId, found.mcpTool], ['teach', 'education.verify', 'verify_education'])
  }
  for (const said of ['I teach biology, make a lesson on cells', 'make a teacher dashboard', 'draw a school org chart', 'connect Google Classroom']) {
    assert.notEqual(matchChatIntent(said)?.intent, 'education.teach', said)
    assert.equal(matchTeach(said), false, said)
  }
  assert.match(read('web/app/imports/ui/components/chat-cards/TeachCard.jsx'), /href=\{TEACH_ENTRY\.path\}/)
})

// ---------- Staff educator mode: who ----------

test('only a verified @slatebox.com PRIMARY address may turn on educator mode', () => {
  assert.equal(staffModeEligible(staffer()), true)
  assert.equal(staffModeEligible(staffer({ emails: [{ address: 'Tim@SlateBox.com', verified: true }] })), true, 'any case')
  assert.equal(staffModeEligible(staffer({ emails: [{ address: 'tim@slatebox.com', verified: false }] })), false, 'unverified')
  assert.equal(staffModeEligible(staffer({ emails: [{ address: 'tim@slatebox.com' }] })), false, 'no verified flag')
  assert.equal(staffModeEligible(staffer({ emails: [{ address: 'ms.lee@school.org', verified: true }, { address: 'x@slatebox.com', verified: true }] })), false, 'a second address never counts')
  for (const address of ['tim@mail.slatebox.com', 'tim@notslatebox.com', 'tim@slatebox.com.evil.io', 'tim@slatebox.co', 'slatebox.com@gmail.com'])
    assert.equal(staffModeEligible(staffer({ emails: [{ address, verified: true }] })), false, address)
  assert.equal(staffModeEligible(staffer({ isAnonymous: true })), false, 'a guest')
  assert.equal(staffModeEligible(staffer({ classroom: { student: true } })), false, 'a student account')
  assert.equal(staffModeEligible(staffer({ emails: [] })), false)
  assert.equal(staffModeEligible(null), false)
})

test('a non-staff account, or an unverified slatebox.com one, is refused 403 by the action (exec, MCP, API)', async () => {
  const { registry, users } = staffWorld()
  users.set('ana', { _id: 'ana', emails: [{ address: 'ana@gmail.com', verified: true }] })
  users.set('eve', { _id: 'eve', emails: [{ address: 'eve@slatebox.com', verified: false }] })
  for (const userId of ['ana', 'eve']) {
    for (const principal of [{ kind: 'person', userId, scopes: ['profile:write'] }, { kind: 'agent', userId, tokenId: 't', tokenName: 'Agent', scopes: ['profile:write'] }]) {
      await assert.rejects(registry.run(principal, 'education.staffMode', { on: true }), (error) => error.status === 403 && error.code === 'forbidden', `${userId} ${principal.kind}`)
    }
    assert.equal(users.get(userId).education, undefined, 'nothing written')
  }
})

// ---------- Staff educator mode: on and off ----------

test('on: educationActive, source staff, a year, slatebox.com; off: the record there was comes back exactly', () => {
  const before = staffer({ education: schoolRecord })
  const on = staffModeChange(before, { on: true }, NOW)
  assert.equal(on.ok, true)
  assert.deepEqual(on.set.educationStaffPrev, { record: schoolRecord })
  assert.deepEqual(on.set.education, staffRecord({ now: NOW }))
  assert.equal(on.set.education.track, 'k12', 'k12 unless chosen')
  const after = apply(before, on)
  assert.equal(educationActive(after.education, NOW), true)
  assert.equal(after.education.source, STAFF_SOURCE)
  assert.equal(after.education.domain, 'slatebox.com')
  assert.equal(after.education.emailHash, null, 'no school address, so the one-address index never sees it')
  assert.equal(after.education.expiresAt, NOW + 365 * DAY_MS)
  assert.ok(EDUCATION_SOURCES.includes('staff'))
  assert.equal(educatorSummary(after.education, NOW).source, 'staff')
  // the school type, chosen while on: the record kept stays the first one
  const higher = staffModeChange(after, { on: true, track: 'higher-ed' }, NOW + 1)
  assert.deepEqual(higher.set, { 'education.track': 'higher-ed' })
  const switched = apply(after, higher)
  assert.deepEqual(switched.educationStaffPrev, { record: schoolRecord })
  assert.equal(staffModeChange(switched, { on: true, track: 'higher-ed' }, NOW).changed, false, 'already so: no write, no audit')
  const off = apply(switched, staffModeChange(switched, { on: false }, NOW + 2))
  assert.deepEqual(off.education, schoolRecord, 'exactly as it was')
  assert.equal('educationStaffPrev' in off, false)
})

test('off with no record before clears it; off when not on changes nothing; a real verification since is left alone', () => {
  const fresh = apply(staffer(), staffModeChange(staffer(), { on: true, track: 'higher-ed' }, NOW))
  assert.deepEqual(fresh.educationStaffPrev, { record: null })
  assert.equal(fresh.education.track, 'higher-ed')
  const cleared = apply(fresh, staffModeChange(fresh, { on: false }, NOW))
  assert.equal('education' in cleared, false)
  assert.equal(educationActive(cleared.education, NOW), false)
  assert.equal(staffModeChange(staffer(), { on: false }, NOW).changed, false)
  const real = staffer({ education: schoolRecord, educationStaffPrev: { record: null } })
  const off = staffModeChange(real, { on: false }, NOW)
  assert.equal(off.changed, false)
  assert.equal(off.set, undefined, 'the real record is never replaced')
  assert.deepEqual(staffModeChange(staffer(), { on: true, track: 'college' }, NOW).code, 'invalid')
  assert.deepEqual(staffModeChange(staffer(), {}, NOW).code, 'invalid')
})

test('the action turns it on and off for staff and records education.staffToggle each time', async () => {
  const { registry, users, audits } = staffWorld()
  users.set('tim', staffer({ education: schoolRecord }))
  const person = { kind: 'person', userId: 'tim', scopes: ['profile:write'] }
  const on = await registry.run(person, 'education.staffMode', { on: true })
  assert.equal((on.body ?? on).staffMode, true)
  assert.equal(educationActive(users.get('tim').education, NOW), true)
  assert.equal(users.get('tim').education.source, 'staff')
  const off = await registry.run(person, 'education.staffMode', { on: false })
  assert.equal((off.body ?? off).staffMode, false)
  assert.deepEqual(users.get('tim').education, schoolRecord)
  assert.deepEqual(audits.map((a) => [a.action, a.details.mode]), [['education.staffToggle', 'on'], ['education.staffToggle', 'off']])
  // the activity log row itself: a known action, details from the fixed list
  assert.ok(AUDIT_ACTIONS['education.staffToggle'])
  const entry = buildEntry({ scope: 'server', at: NOW, via: 'app', action: 'education.staffToggle', actor: { kind: 'person', userId: 'tim' }, target: { type: 'person', id: 'tim' }, details: { mode: 'on', source: 'staff', kind: 'k12' } })
  assert.equal(entry.action, 'education.staffToggle')
  assert.deepEqual(entry.details, { mode: 'on', source: 'staff', kind: 'k12' })
})

test('the server: the same check on every call, the audit row, the method and its rate limit', () => {
  const server = read('web/app/server/education/meteor.js')
  const fn = server.slice(server.indexOf('export async function educationStaffMode('), server.indexOf('\nMeteor.methods({'))
  assert.match(fn, /notHere\(\)/)
  assert.match(fn, /fields: \{ emails: 1, isAnonymous: 1, isDisabled: 1, classroom: 1, education: 1, educationStaffPrev: 1 \}/, 'the account read here, never the caller\'s word')
  assert.match(fn, /staffModeChange\(user \|\| null, \{ on, track \}, now\)/)
  assert.match(fn, /action: 'education\.staffToggle'/)
  assert.match(server, /async \[M\.staffMode\]\(input\) \{\s+check\(input, \{ on: Boolean, track: Match\.Maybe\(Match\.OneOf\(\.\.\.EDUCATION_TRACKS\)\) \}\)\s+return educationStaffMode\(this\.userId, input\)/)
  assert.match(server, /\[M\.staffMode\]: \d+/)
  assert.equal(EDUCATION_METHODS.staffMode, 'education.staffMode')
  // never published: the kept record
  assert.doesNotMatch(read('web/app/server/publications.js'), /educationStaffPrev/)
})

// ---------- Not a real credential, not anyone else's bill ----------

test('Admin › Education leaves staff out of its lists and counts, and the yearly sweep never mails them', () => {
  const server = read('web/app/server/education/meteor.js')
  const search = server.slice(server.indexOf('async [M.adminSearch]('), server.indexOf('async [M.adminGrant]('))
  assert.match(search, /'education\.source': \{ \$ne: STAFF_SOURCE \}/)
  const sweep = server.slice(server.indexOf('async function yearlySweep('), server.indexOf('Meteor.startup('))
  assert.match(sweep, /'education\.source': \{ \$ne: STAFF_SOURCE \}/)
  // the review queue holds only requests people made through the school path; educator mode never adds one
  const fn = server.slice(server.indexOf('export async function educationStaffMode('), server.indexOf('\nMeteor.methods({'))
  assert.doesNotMatch(fn, /EducationReviews|addReview|sendLink/)
})

test('nothing that certifies a person reads the education record: badges and certificates are unaffected', () => {
  for (const path of ['web/app/server/credentials/core.mjs', 'web/app/server/actions/learn-credentials.mjs'])
    assert.doesNotMatch(read(path), /\beducation\b|educationActive|educatorSummary/, path)
})

test('a team keeps paying a Business seat for a staffer in educator mode; a real teacher still is none', () => {
  const member = { emails: [{ address: 'tim@slatebox.com', verified: true }], services: { password: { bcrypt: 'x' } } }
  const staffOn = { ...member, education: staffRecord({ now: NOW }) }
  const teacher = { ...member, education: schoolRecord }
  assert.equal(billableMember(member, { now: NOW }), true)
  assert.equal(billableMember(staffOn, { now: NOW }), true, 'educator mode changes no team\'s bill')
  assert.equal(billableMember(teacher, { now: NOW }), false, 'a verified teacher is no seat (unchanged)')
  assert.match(read('web/app/server/business-billing.mjs'), /'education\.source': 1/)
})

test('the page: the toggle only for an eligible account, the staff chip, and Profile says it is a preview', () => {
  const menu = read('web/app/imports/ui/components/AccountMenu.jsx')
  assert.match(menu, /const staffEligible = metered\(\) && staffModeEligible\(user\)/)
  assert.match(menu, /\{staffEligible && <MenuItem role="menuitemcheckbox" aria-checked=\{staffOn\}/)
  assert.match(menu, /EDUCATION_METHODS\.staffMode, \{ on: !staffOn \}/)
  assert.match(menu, /\{staffOn && <Chip[^>]*label=\{STAFF_WORDS\.chip\}/)
  assert.equal(STAFF_WORDS.toggle, 'Educator mode (staff preview)')
  assert.equal(STAFF_WORDS.chip, 'Educator mode (staff)')
  assert.match(read('web/app/imports/ui/pages/Profile.jsx'), /educationChip = isStaffMode\(user\.education\)\s+\? <Chip label=\{STAFF_WORDS\.chip\}/)
  const pane = read('web/app/imports/ui/components/profile/EducationPane.jsx')
  assert.match(pane, /status\?\.source === 'staff'/)
  assert.match(pane, /STAFF_WORDS\.preview/)
  assert.ok(isStaffMode({ source: 'staff' }) && !isStaffMode(schoolRecord) && !isStaffMode(null))
})

// ---------- Staff educator mode ends when the account stops being eligible ----------

test('a staff record lapses once the primary address is no longer a verified @slatebox.com one, and reverts exactly', () => {
  const on = apply(staffer({ education: schoolRecord }), staffModeChange(staffer({ education: schoolRecord }), { on: true }, NOW))
  assert.equal(staffModeLapsed(on), false, 'still eligible')
  assert.equal(staffModeRevert(on), null, 'nothing to undo')
  const cases = {
    'primary changed (unverified)': { emails: [{ address: 'tim@gmail.com', verified: false }, { address: 'tim@slatebox.com', verified: true }] },
    'primary changed (verified elsewhere)': { emails: [{ address: 'tim@gmail.com', verified: true }] },
    'primary unverified': { emails: [{ address: 'tim@slatebox.com', verified: false }] },
    'no address': { emails: [] },
    'turned off': { isDisabled: true },
    'now a student': { classroom: { student: true } },
  }
  for (const [label, over] of Object.entries(cases)) {
    const lapsed = { ...on, ...over }
    assert.equal(staffModeLapsed(lapsed), true, label)
    const back = apply(lapsed, staffModeRevert(lapsed))
    assert.deepEqual(back.education, schoolRecord, `${label}: the record there was`)
    assert.equal('educationStaffPrev' in back, false, label)
  }
  // with no record before, the revert clears it
  const fresh = apply(staffer(), staffModeChange(staffer(), { on: true }, NOW))
  const gone = { ...fresh, emails: [{ address: 'tim@gmail.com', verified: true }] }
  assert.equal('education' in apply(gone, staffModeRevert(gone)), false)
  // a real record is never a lapsed staff one
  assert.equal(staffModeLapsed({ emails: [{ address: 'x@gmail.com', verified: true }], education: schoolRecord }), false)
})

test('an account no longer eligible may still turn its own educator mode off, never on', () => {
  const on = apply(staffer(), staffModeChange(staffer(), { on: true }, NOW))
  const moved = { ...on, emails: [{ address: 'tim@gmail.com', verified: true }] }
  const off = staffModeChange(moved, { on: false }, NOW)
  assert.equal(off.ok, true)
  assert.equal('education' in apply(moved, off), false)
  assert.equal(staffModeChange(moved, { on: true }, NOW).code, 'forbidden')
  assert.equal(staffModeChange(moved, { on: true, track: 'higher-ed' }, NOW).code, 'forbidden', 'nor change the school type')
})

test('the server turns a lapsed staff record off: watched, at sign-in, and refused at use by the meter', () => {
  const server = read('web/app/server/education/meteor.js')
  const revert = server.slice(server.indexOf('export async function revertLapsedStaffMode('), server.indexOf('\nMeteor.methods({'))
  assert.match(revert, /staffModeRevert\(user\)/)
  assert.match(revert, /action: 'education\.staffToggle'[^\n]*actor: \{ kind: 'system' \}[^\n]*reason: 'not-eligible'/)
  assert.match(revert, /Accounts\.onLogin\(/)
  // a turn-off lands only while the record is still the staff one
  assert.match(server, /const selector = answer\.on \? \{ _id: userId \} : \{ _id: userId, 'education\.source': STAFF_SOURCE \}/)
  const startup = server.slice(server.lastIndexOf('Meteor.startup('))
  assert.match(startup, /Meteor\.users\.find\(\{ 'education\.source': STAFF_SOURCE \}, \{ fields: STAFF_WATCH_FIELDS \}\)\s+\.observeChangesAsync\(\{ added: revertQuietly, changed: revertQuietly \}\)/)
  assert.match(startup, /name: 'education_staff_mode'/)
  for (const field of ['emails', 'isDisabled', 'classroom', 'education', 'educationStaffPrev']) assert.match(server, new RegExp(`STAFF_WATCH_FIELDS = \\{[^}]*\\b${field}: 1`), field)
  assert.match(read('web/app/server/metering/meteor.js'), /educatorNow = [^\n]*\n\s+&& !staffModeLapsed\(user\)/)
})

test('educator mode is the staffer\'s alone: no class team for teammates, and still in the team pool they pay a seat for', () => {
  const server = read('web/app/server/education/meteor.js')
  const hint = server.slice(server.indexOf('export async function classroomHint('), server.indexOf('export async function educationStaffMode('))
  assert.match(hint, /isOrgOwner: true, 'education\.status': 'verified', 'education\.source': \{ \$ne: STAFF_SOURCE \}/)
  const org = { _id: 'team', business: { status: 'active', members: 3, currentPeriodEnd: NOW + 30 * DAY_MS } }
  const base = { _id: 'tim', orgId: 'team', emails: [{ address: 'tim@slatebox.com', verified: true }] }
  const plain = teamPool({ user: base, org, now: NOW })
  assert.deepEqual(plain, { id: 'team', members: 3 })
  assert.deepEqual(teamPool({ user: { ...base, education: staffRecord({ now: NOW }) }, org, now: NOW }), plain, 'a staffer in educator mode draws on the pool, like any seat')
  assert.equal(teamPool({ user: { ...base, education: schoolRecord }, org, now: NOW }), null, 'a verified teacher has their own (unchanged)')
  assert.match(read('web/app/server/metering/pool.mjs'), /educationActive\(user\.education, now\) && !isStaffMode\(user\.education\)/)
})

// ---------- helpers ----------

function apply(user, change) {
  const next = structuredClone(user)
  for (const [key, value] of Object.entries(change.set || {})) {
    const path = key.split('.')
    let at = next
    for (const part of path.slice(0, -1)) at = at[part]
    at[path.at(-1)] = structuredClone(value)
  }
  for (const key of Object.keys(change.unset || {})) delete next[key]
  return next
}

// The registry over a fake education service that runs the same rule the server does (staffModeChange).
function staffWorld() {
  const users = new Map()
  const audits = []
  const education = {
    here: () => true,
    async status(userId) {
      return { ...educatorSummary(users.get(userId)?.education, NOW), inReview: false, on: true, allowance: null, here: true }
    },
    async staffMode(userId, input) {
      const user = users.get(userId) || null
      const answer = staffModeChange(user, input, NOW)
      if (!answer.ok) throw Object.assign(new Error(answer.message), { errorType: 'Meteor.Error', error: answer.code, reason: answer.message })
      users.set(userId, apply(user, answer))
      if (answer.changed) audits.push({ action: 'education.staffToggle', details: { mode: answer.on ? 'on' : 'off', source: 'staff', ...(answer.track && { kind: answer.track }) } })
      return { ...(await education.status(userId)), staffMode: answer.on }
    },
  }
  return { users, audits, registry: createAppRegistry({ deps: { education, loadUser: async (id) => ({ _id: id }) }, now: () => NOW }) }
}
