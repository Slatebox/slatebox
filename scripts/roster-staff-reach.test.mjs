// A team admin's or drive owner's right on a school student's slate (server/roster/staff-reach.mjs): only while they are
// present staff on that student's roster, and for a class slate that class's present teacher. Three parts:
//  - the shared role function takes an admin right only as staff-reach mints it, for that one slate;
//  - every place in the app that works out team admin for a slate is listed here, and goes through it; a new one fails
//    until it does (or is listed with why it reads no slate);
//  - what it costs: one read for an ordinary slate's owner, a few for a student's slate, read afresh each time (nothing
//    kept between questions, so a recheck on any server sees a change at once).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SLATE_ADMIN, adminOn, resolveSlateRole } from '../web/app/server/methods/slate-role.mjs'
import { createStaffReach } from '../web/app/server/roster/staff-reach.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const read = (file) => readFileSync(join(app, file), 'utf8')

function filesUnder(dir) {
  const out = []
  for (const name of readdirSync(join(app, dir))) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (statSync(join(app, path)).isDirectory()) out.push(...filesUnder(path))
    else if (/\.(m?js|ts|tsx|jsx)$/.test(name) && !/\.test\./.test(name)) out.push(path)
  }
  return out
}
// the app's server and API code, and the enterprise features' server code (paths from web/app)
const SOURCES = [...filesUnder('server'), ...filesUnder('imports/api'), ...filesUnder('../../enterprise/server')].map((file) => relative(app, join(app, file)))

test('the shared role function takes an admin right only as staff-reach mints it, for that slate', () => {
  const board = { _id: 's1', userId: 'maya', orgId: 'team', options: { isPrivate: true } }
  const user = { _id: 'jordan', orgId: 'team' }
  assert.equal(resolveSlateRole(board, user, true, []), null, 'a bare true is no right')
  assert.equal(resolveSlateRole(board, user, { [SLATE_ADMIN]: true, slateId: 'other' }, []), null, 'minted for another slate')
  assert.equal(resolveSlateRole(board, user, { slateAdmin: true, slateId: 's1' }, []), null, 'a look-alike')
  assert.equal(resolveSlateRole(board, user, { [SLATE_ADMIN]: true, slateId: 's1' }, []), 'EDIT')
  assert.equal(adminOn({ [SLATE_ADMIN]: true, slateId: 's1' }, { _id: 's1' }), true)
})

test('only staff-reach mints the admin right', () => {
  const minting = SOURCES.filter((file) => /\[SLATE_ADMIN\]\s*:/.test(read(file)))
  assert.deepEqual(minting, ['server/roster/staff-reach.mjs'])
})

// Every door: where it works out team admin (or a drive's owner) for a slate, and what in it
// asks staff-reach. A pattern that is no longer there fails: the door no longer goes through it.
const DOORS = [
  ['open (page, canvas, comments, download, presentations)', 'server/common/slate-access.js', /slateAdminOf\(user, slate, isTeamAdmin\)/],
  ['open (slates.open, saves)', 'server/methods/slates.js', /slateAdmin,/],
  ['open: the rule itself', 'server/common/slate-open-role.mjs', /await slateAdmin\(user, slate\)/],
  ['open: a save from the canvas', 'server/methods/native-slate-save.mjs', /slateAdmin/],
  ['share (an access link)', 'server/methods/users.js', /await slateAdmin\(user, slate\)/],
  ['list and search (Slates page)', 'server/methods/slates.js', /teamListExclusion\(user\._id, user\.orgId\)/],
  ['list and search (Slates page): the selector', 'imports/api/common/slateFilter.js', /opts\.adminExclusion/],
  ['list and search (an agent, the API, the CLI)', 'server/actions/mount.js', /teamListExclusion\(/],
  ['list and search (an agent): the selector', 'server/actions/slate-list.mjs', /adminExclusion/],
  ['drives and their slates (project role)', 'server/projects/access-meteor.js', /driveRight: \(userId, drive\) => staffReach\.driveRight\(userId, drive\)/],
  ['a slate in a project (its owner asked: someone else\'s student slate)', 'server/projects/access-meteor.js', /slateReach: \(userId, slate\) => staffReach\.slateReach\(userId, slate\)/],
  ['a slate in a project: the rule', 'server/projects/project-access.mjs', /await slateReach\(user\._id, board\)/],
  ['drives: the rule', 'server/projects/project-access.mjs', /await driveRight\(user\._id, drive\)/],
  ['a project\'s list: the rule', 'server/projects/project-access.mjs', /await slateReaches\(user\._id, students\.map/],
  ['a project\'s list: asked of staff-reach', 'server/projects/access-meteor.js', /slateReaches: \(userId, slates\) => staffReach\.slateReaches\(userId, slates\)/],
  ['a project\'s list and search (its page)', 'server/methods/slates.js', /if \(shut\.length\) sFilter\.push\(\{ _id: \{ \$nin: shut \} \}\)/],
  ['a project\'s list (an agent, the API, the CLI)', 'server/actions/mount.js', /projectAccess\.shutSlates\(\{ _id: userId, orgId \}, projectIds, \{ token: true \}\)/],
  ['a project\'s slates, items and numbers', 'server/projects/core.mjs', /access\.shutSlates\(who\.user, ids/],
  ['organizing a project with the agent', 'server/projects/organize.mjs', /const selector = await core\.listed\(who, ids\)/],
  ['a project\'s slates for a recipe\'s person', 'server/projects/api.mjs', /await c\.listed\(/],
  ['a recipe\'s run reads them for its person', '../../enterprise/server/recipes/runner.mjs', /projects\.listSlates\(instance\.projectId, \{ folders: true, userId: instance\.ownerId \}\)/],
  ['a recipe\'s watched slates and its choices', '../../enterprise/server/recipes/service.mjs', /projects\.listSlates\(projectId, \{ folders: true, userId \}\)[\s\S]+projects\.listSlates\(projectId, \{ folders: true, userId: principal\.userId \}\)/],
  ['trash (a leaver\'s, for the team owner)', 'server/trash/meteor.js', /ownerReaches: \(userId, slate\) => staffReach\.slateRight\(userId, slate\)/],
  // (restated 2026-12-24: asked through ask, which keeps each answer for one list; the answer is still ownerReaches')
  ['trash: the rule', 'server/trash/core.mjs', /await ask\.ownerReaches\(principal\.userId/],
  ['trash: the rule, once a list', 'server/trash/core.mjs', /ownerReaches: once\('ownerReaches', ownerReaches, \(userId, slate\) => \[userId, slate\.userId, slate\.projectId\]\)/],
  ['export (the team\'s slates)', 'server/team-export/meteor.js', /slatesShut/],
  ['export: the rule', 'server/team-export/transfer.mjs', /slatesShut/],
  ['library (publish as the team\'s admin)', 'server/library/meteor.js', /adminReaches: \(userId, slate\) => staffReach\.slateRight\(userId, slate\)/],
  ['library: the rule', 'server/library/core.mjs', /await adminReaches\(principal\.userId, slate\)/],
  ['removing a member, with their slates', 'server/methods/team-member-slates.js', /async function checkStudent\(callerId, memberId\) \{\n {2}if \(await staffReach\.slateRight\(callerId, \{ _id: `member \$\{memberId\}`, userId: memberId, projectId: null \}\)\) return\n {2}throw new Meteor\.Error\('remove-denied'/],
  ['SCIM: a leaver\'s slates to the team', 'server/scim/meteor.js', /classroom\.student/],
  ['the live relay (read and write)', 'server/common/relay-seats-meteor.js', /\.\.\.slateOpenStores/],
]

test('removing a member: the window and the removal both ask staff-reach for the caller, the removal before it changes anything', () => {
  const text = read('server/methods/team-member-slates.js')
  const method = (name) => {
    const from = text.indexOf(`'organizations.${name}': async function ${name}(`)
    assert.ok(from > 0, name)
    return text.slice(from, text.indexOf('\n  },\n', from))
  }
  const ASKED = 'await checkStudent(this.userId, memberId)\n'
  for (const name of ['removalPreview', 'removeMember']) assert.equal(method(name).split(ASKED).length, 2, `${name} asks it once`)
  // what the removal waits for before it asks: who the caller and the member are, and nothing else
  const before = method('removeMember').split(ASKED)[0]
  assert.deepEqual(before.match(/await [^\n]*/g), ['await removalTeam(this.userId, memberId, shown?.teamId)'])
  assert.doesNotMatch(before, /Async\(|\.(update|delete|insert|remove|record)\w*\(/)
  // the window says no more than the refusal: it asks before it works out what would go
  const shown = method('removalPreview')
  assert.ok(shown.indexOf(ASKED) < shown.indexOf('goesBecause(') && shown.indexOf(ASKED) < shown.indexOf('slateCount:'))
})

test('every door that works out team admin for a slate goes through staff-reach', () => {
  const missing = DOORS.filter(([, file, pattern]) => !pattern.test(read(file))).map(([door, file]) => `${door}: ${file}`)
  assert.deepEqual(missing, [])
  // an API token and an agent's token never act as a team's admin on a slate: the role is asked with no admin right
  const token = read('server/api-token-core.mjs')
  for (const call of token.match(/resolveSlateRole\([^)]*\)/g) || []) assert.match(call, /resolveSlateRole\(slate, caller, false,/, call)
  // and every other call of the shared role function passes what slateAdmin answered, or no right at all
  for (const file of SOURCES) {
    const text = read(file)
    for (const call of text.match(/(resolveSlateRole|deckAuthorRole)\([^,]+,[^,]+,\s*[^,)]+/g) || []) {
      const admin = call.split(',')[2].trim()
      if (admin === 'false' || file === 'server/methods/slate-role.mjs') continue
      assert.match(text, /slateAdmin(Of)?\(/, `${file}: ${call} — its admin right must come from slateAdmin (roster/staff-reach-meteor.js)`)
    }
  }
})

// Every other place that reads a team's admin claim, and why it reads no slate. A new one fails here: route it through
// roster/staff-reach.mjs if it reaches a slate, else list it.
const NOT_A_SLATE = {
  'imports/api/billing/pay-route.mjs': 'who pays for the team',
  'imports/api/common/AuthManager.js': 'the claim itself',
  'imports/api/common/server-admin-rules.mjs': 'this server\'s administrator',
  'server/account-review/meteor.js': 'account review',
  'server/join-requests/meteor.js': 'who may let someone join',
  'server/metering/meteor.js': 'the team\'s spend',
  'server/metering/refusal-pay.mjs': 'the team\'s spend',
  'server/methods/ai/ai-settings-core.mjs': 'the team\'s model settings',
  'server/methods/ai/ai-settings.js': 'the team\'s model settings',
  'server/oauth/meteor.js': 'what a consent page says of the team (an agent gets no admin right: api-token-core.mjs)',
  'server/permissions.js': 'the team document',
  'server/projects/core.mjs': 'sharing a drive with the whole team (the person must manage the drive first: project-access.mjs driveRight)',
  'server/projects/meteor.js': 'passes hasClaim to projects/core.mjs',
  'server/projects/project-role.mjs': 'the drive rule, given teamAdmin by project-access.mjs (driveRight)',
  'server/publications.js': 'the team\'s member list',
  'server/methods/messages.js': 'whether the writer is offered the team\'s member list; the slate is asked through common/slate-access.js',
  'server/roster/departed-meteor.js': 'the roster gate itself',
  'server/roster/departed.mjs': 'the roster gate itself',
  'server/roster/meteor.js': 'the roster\'s own pages',
  'server/roster/service.mjs': 'the roster\'s own pages',
  'server/roster/staff-reach-meteor.js': 'staff-reach',
  'server/roster/staff-reach.mjs': 'staff-reach',
  'server/scim/admin.mjs': 'the team\'s directory settings',
  'server/selfhost-options/meteor.js': 'this install\'s options',
  'server/shapes/meteor.js': 'the team\'s shapes',
  'server/shapes/shape-library.mjs': 'the team\'s shapes',
  'server/sso/admin.mjs': 'the team\'s single sign-on',
  'server/sso/index.js': 'the team\'s single sign-on',
  'server/tips/meteor.js': 'which example the person\'s own tips email shows; it reads only slates they own (userId)',
  'server/tips/recipes.mjs': 'the same choice, from a yes or no; it reads nothing itself',
  'server/team-export/export-core.mjs': 'the export\'s writer, after transfer.mjs refused (slatesShut)',
  'server/methods/slateAccess.js': 'whether the Share window may name a teammate without a name by their address, as the team page does (canViewUsers)',
  'server/methods/users.js': 'members and their profiles; its slate door is listed above',
  '../../enterprise/server/connect-hub/admin.mjs': 'the team\'s connected apps',
  '../../enterprise/server/connect-hub/meteor.js': 'the team\'s connected apps',
  '../../enterprise/server/learn/evidence.mjs': 'a team\'s training reports, for its owner or admins as they are now (common/team-person.js: not a class team someone off the roster still holds)',
  '../../enterprise/server/live/meteor.js': 'the team\'s Live settings',
  '../../enterprise/server/live/team-settings.mjs': 'the team\'s Live settings',
  '../../enterprise/server/live/transcripts.mjs': 'the team\'s call transcripts (a student account never starts a call: live/entitlement.mjs)',
  '../../enterprise/server/recipes/meteor.js': 'who may switch the team\'s recipes on',
  '../../enterprise/server/recipes/service.mjs': 'who may switch the team\'s recipes on',
}
const ADMIN_READ = /isTeamAdmin|userHasClaim|hasClaim\(|'admin-claim'|adminClaim|teamAdmin/

test('every place that reads a team\'s admin claim is a listed door or reads no slate', () => {
  const doors = new Set(DOORS.map(([, file]) => file))
  const unlisted = SOURCES.filter((file) => ADMIN_READ.test(read(file)) && !doors.has(file) && !NOT_A_SLATE[file])
  assert.deepEqual(unlisted, [], 'a new place works out team admin: route it through roster/staff-reach.mjs, or list it here with why it reads no slate')
  const gone = Object.keys(NOT_A_SLATE).filter((file) => !SOURCES.includes(file) || !ADMIN_READ.test(read(file)))
  assert.deepEqual(gone, [], 'listed but no longer reading it: take it off the list')
})

/** A school: Jordan teaches Biology (Maya in it); Pat is a team admin who is no staff on the roster. Each read counted. */
function school() {
  const counted = { identities: 0, classes: 0, users: 0, projects: 0 }
  const store = (name, rows) => {
    const c = memoryCollection(rows)
    for (const fn of ['find', 'findOne', 'countDocuments']) {
      const real = c[fn].bind(c)
      c[fn] = (...args) => { counted[name] += 1; return real(...args) }
    }
    return c
  }
  const stores = {
    identities: store('identities', [
      { _id: 'i-j', connectionId: 'c1', userId: 'jordan', role: 'teacher' },
      { _id: 'i-m', connectionId: 'c1', userId: 'maya', role: 'student' },
    ]),
    classes: store('classes', [{ _id: 'bio', connectionId: 'c1', projectId: 'p-bio', teacherUserId: 'jordan' }]),
    users: store('users', [{ _id: 'maya', classroom: { student: true } }, { _id: 'jordan' }, { _id: 'pat' }, { _id: 'ann' }]),
    projects: store('projects', [{ _id: 'p-bio', rootId: null, roster: { classId: 'bio' } }]),
  }
  let clock = 0
  const reach = createStaffReach({ ...stores, now: () => clock })
  return { reach, counted, stores, tick: (ms) => { clock += ms }, total: () => Object.values(counted).reduce((a, b) => a + b, 0) }
}

test('the cost: no read for one\'s own slate, one for an ordinary slate; a student\'s read afresh every time, so a change shows at once', async () => {
  const s = school()
  assert.equal(await s.reach.slateRight('ann', { _id: 'a1', userId: 'ann', projectId: null }), true)
  assert.equal(s.total(), 0, 'one\'s own slate: nothing read')
  assert.equal(await s.reach.slateRight('pat', { _id: 'o1', userId: 'ann', projectId: null }), true)
  assert.equal(s.total(), 1, 'an ordinary slate: one read by id (is its owner a student account?)')
  const before = s.total()
  assert.equal(await s.reach.slateRight('pat', { _id: 'm1', userId: 'maya', projectId: null }), false, 'no staff on her roster')
  const once = s.total() - before
  assert.ok(once <= 3, `${once} reads the first time`)
  const again = s.total()
  await s.reach.slateRight('pat', { _id: 'm2', userId: 'maya', projectId: null })
  assert.equal(s.total() - again, once, 'nothing kept from one question to the next: every server reads afresh')
  // a change shows at the very next question, with nothing to forget
  assert.equal(await s.reach.slateRight('jordan', { _id: 'm1', userId: 'maya', projectId: null }), true)
  await s.stores.identities.updateOne({ _id: 'i-j' }, { $set: { archivedAt: new Date(0) } })
  assert.equal(await s.reach.slateRight('jordan', { _id: 'm1', userId: 'maya', projectId: null }), false)
})

test('the rule: present staff on the student\'s roster; for a class slate its present teacher; unknown means no', async () => {
  const s = school()
  const maya = { _id: 'm1', userId: 'maya', projectId: null }
  const inBio = { _id: 'm2', userId: 'maya', projectId: 'p-bio' }
  assert.equal(await s.reach.slateRight('jordan', maya), true)
  assert.equal(await s.reach.slateRight('jordan', inBio), true)
  assert.equal(await s.reach.slateRight('pat', inBio), false)
  // Jordan leaves the roster
  await s.stores.identities.updateOne({ _id: 'i-j' }, { $set: { archivedAt: new Date(0) } })
  assert.equal(await s.reach.slateRight('jordan', maya), false)
  assert.equal(await s.reach.slateRight('jordan', inBio), false)
  assert.equal(await s.reach.slateRight('maya', inBio), true, 'its owner, always')
  // an unreadable roster: no
  const broken = createStaffReach({ ...s.stores, identities: { find: () => { throw new Error('down') }, findOne: async () => { throw new Error('down') } }, now: () => 0 })
  assert.equal(await broken.slateRight('jordan', maya), false)
})

test('a student in 25 teams: a list of her slates reads her rows and account once, in one go', async () => {
  const s = school()
  const slates = Array.from({ length: 25 }, (_, i) => ({ _id: `t${i}`, userId: 'maya', orgId: `team${i}`, projectId: null }))
  const before = s.total()
  const allowed = await s.reach.allowedSlates('jordan', slates)
  assert.equal(allowed.length ?? allowed.size, 25)
  const reads = s.total() - before
  assert.ok(reads <= 4, `${reads} reads for 25 slates in 25 teams`)
})

test('the rule reads the same, word for word, at the top of the file that enforces it and in docs/classes.md', () => {
  const header = read('server/roster/staff-reach.mjs').split('\n').filter((line) => line.startsWith('//')).map((line) => line.replace(/^\/\/ ?/, ''))
  const rule = header.join(' ').replace(/\s+/g, ' ').match(/1\. Its owner\..*?once the class has gone back\./)?.[0]
  assert.ok(rule, 'the five lines head staff-reach.mjs')
  const docs = readFileSync(new URL('../docs/classes.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
  assert.ok(docs.includes(rule), 'docs/classes.md has the same five lines')
})

test('the Classes page says in one line which classes wait, for whom, and that the teacher is set in the school\'s roster', async () => {
  const { unattendedNote } = await import('../web/app/imports/ui/classes/school-signin.mjs')
  assert.equal(unattendedNote([{ name: 'Biology 3', waitsFor: 'Sam Ortiz' }]), "Biology 3 (for Sam Ortiz) waits for its teacher, who is set in the school's roster. Its students keep their work.")
  assert.equal(unattendedNote([{ name: 'Art', waitsFor: null }, { name: 'Biology 3', waitsFor: 'Sam Ortiz' }]), "Art, Biology 3 (for Sam Ortiz) wait for their teachers, who are set in the school's roster. Their students keep their work.")
  assert.doesNotMatch(unattendedNote([{ name: 'A', waitsFor: 'B' }]), /\n/)
})
