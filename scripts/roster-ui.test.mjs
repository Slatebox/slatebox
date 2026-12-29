// Slatebox Classes in the browser and the routes (web/app/imports/ui/classes, pages/Classes.jsx,
// pages/ClassJoin.jsx, server/roster/school-signin.mjs): class links and cards read from the
// address, the sign-in fragment, plain words for every refusal, the IT note, the school sign-in
// buttons only for vendors that are set up, idempotent code exchange, the state check, and no
// Clever or ClassLink card in the integrations gallery. Clever is dormant (2026-12-03): hidden unless
// settings.roster.clever.enabled; its own tests run with the switch on.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { presentationsLine, DISCONNECT_QUESTION, classNameTyped, endClassAll, endClassLines, endedNote, endsElsewhereNote, removeFromClassQuestion, studentSlatesLine, deletingNote, missingNote, partialNote, unplacedNote, unsureNote, waitingNote, removeStoppedLabel, stoppedNote, classLine, copyTargets, itNote, newVerifier, readClassLink, readFragment, signInProblem, startUrl, SIGNIN_PROBLEMS } from '../web/app/imports/ui/classes/school-signin.mjs'
import { CLASSES_END } from '../web/app/imports/ui/components/teams/team-settings-model.mjs'
import { createSchoolSignIn, redirectUriOf, schoolProviders } from '../web/app/server/roster/school-signin.mjs'
import { cleverEnabled, isCleverEnabled, setCleverEnabled, setRosterVendorApps, rosterVendorApps } from '../web/app/server/roster/vendor-apps.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('class links, cards and the sign-in fragment are read from the address; a next is always this site', () => {
  assert.deepEqual(readClassLink('/c/K7Q4MZ', '#k=abc'), { kind: 'code', code: 'K7Q4MZ', secret: 'abc' })
  assert.deepEqual(readClassLink('/c/card/id123', '#s=xyz'), { kind: 'card', cardId: 'id123', secret: 'xyz' })
  assert.deepEqual(readClassLink('/c', ''), { kind: 'typed' })
  assert.deepEqual(readFragment('#ticket=t&next=//evil.example'), { ticket: 't', verifier: '', link: false, next: '/classes' })
  assert.equal(readFragment('#link=1').link, true)
  assert.equal(readFragment('#link=sealed.mac').link, false, 'the address only says that a link is waiting')
  assert.equal(readFragment('#ticket=t&verifier=v&next=/classes?choose=1').next, '/classes?choose=1')
  assert.match(newVerifier(), /^[0-9a-f]{64}$/)
  assert.equal(startUrl('clever', 'v'), '/oauth/clever/start?verifier=v&next=%2Fclasses')
  assert.equal(classLine({ term: { title: 'Fall 2026' }, studentCount: 1, lastTerm: true }), 'Fall 2026 · 1 student · Last term')
})

test('plain words, US spelling, no all-caps tokens; the IT note names every way in and never demographics', () => {
  for (const words of Object.values(SIGNIN_PROBLEMS)) {
    assert.doesNotMatch(words, /\b[A-Z]{4,}\b/)
    assert.doesNotMatch(words, /authoris|organis|colour|licence/i)
  }
  assert.equal(signInProblem('unknown-code'), SIGNIN_PROBLEMS.failed)
  const note = itNote({ origin: 'https://app.example.test' })
  for (const word of ['ClassLink', 'OneRoster', 'PowerSchool', 'never demographics', 'https://app.example.test/classes']) assert.ok(note.includes(word), word)
  assert.doesNotMatch(note, /clever/i, 'Clever is dormant: the IT note never offers it')
})

test('Clever is dormant by default: one switch, settings.roster.clever.enabled; off means no app, no button, no route', async () => {
  assert.equal(cleverEnabled(undefined), false)
  assert.equal(cleverEnabled({}), false)
  assert.equal(cleverEnabled({ roster: { clever: { enabled: 'true' } } }), false, 'only true turns it on')
  assert.equal(cleverEnabled({ roster: { clever: { enabled: true } } }), true)
  assert.equal(isCleverEnabled(), false, 'off until the server turns it on')
  assert.deepEqual(schoolProviders(), ['classlink'])
  assert.deepEqual(schoolProviders({ clever: true }), ['clever', 'classlink'])
  // credentials entered for both: Clever still never reaches the sign-in or the sync
  setRosterVendorApps(async () => ({ clever: { clientId: 'cid', clientSecret: 'sec' }, classlink: { clientId: 'lid', clientSecret: 'lsec' } }))
  assert.deepEqual(await rosterVendorApps(), { clever: null, classlink: { clientId: 'lid', clientSecret: 'lsec' } })
  const flow = createSchoolSignIn({ apps: async () => ({ clever: { clientId: 'cid', clientSecret: 'sec' }, classlink: { clientId: 'lid', clientSecret: 'lsec' } }), fetch: async () => { throw new Error('no call') }, origin: () => 'https://app.example.test', sealState: (d) => JSON.stringify(d), openState: (t) => JSON.parse(t), rosters: {}, issueTicket: async () => 't' })
  assert.deepEqual(await flow.available(), ['classlink'], 'no "Log in with Clever" button')
  await assert.rejects(flow.start('clever'), (e) => e.status === 404 && e.code === 'not_found')
  await assert.rejects(flow.callback('clever', { query: { code: 'c1' } }), (e) => e.status === 404 && e.code === 'not_found')
  assert.equal(flow.openLink(JSON.stringify({ kind: 'link', who: { source: 'clever', districtId: 'd1' } })), null)
  // the switch on
  setCleverEnabled(true)
  assert.deepEqual(await rosterVendorApps(), { clever: { clientId: 'cid', clientSecret: 'sec' }, classlink: { clientId: 'lid', clientSecret: 'lsec' } })
  setCleverEnabled(false)
  setRosterVendorApps(null)
  // the server: the switch read once from settings, a switched-off sign-in answers 404 at its addresses, Clever Secure Sync never read
  const meteor = read('web/app/server/roster/meteor.js')
  assert.match(meteor, /setCleverEnabled\(cleverEnabled\(Meteor\.settings\)\)/)
  assert.match(meteor, /if \(!offered\.includes\(provider\)\) \{\n\s+handlers\.use\(`\/oauth\/\$\{provider\}`, \(_req, res\) => \{\n\s+res\.writeHead\(404/)
  assert.match(meteor, /clever: \(_connection, token\) => \{\n\s+if \(!isCleverEnabled\(\)\) throw problem\(404/)
  assert.match(read('enterprise/server/meteor.js'), /clever: cleverEnabled\(Meteor\.settings\)/)
  // no Clever in the docs or in what the Classes page and the agent tools say
  assert.doesNotMatch(read('docs/classes.md'), /clever/i)
  assert.doesNotMatch(read('web/app/server/actions/rosters.mjs'), /clever/i)
  assert.doesNotMatch(read('web/app/server/actions/generated/contract.json'), /clever/i)
  const page = read('web/app/imports/ui/pages/Classes.jsx').split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n')
  assert.doesNotMatch(page.replace(/p === 'clever' \? 'Clever' :/, ''), /Clever/)
})

test('school sign-in: no vendor app, no button and a "not set up yet" refusal', async () => {
  setRosterVendorApps(null)
  assert.deepEqual(await rosterVendorApps(), { clever: null, classlink: null })
  const flow = createSchoolSignIn({ apps: rosterVendorApps, fetch: async () => { throw new Error('no call') }, origin: () => 'https://app.example.test', sealState: (d) => JSON.stringify(d), openState: (t) => JSON.parse(t), rosters: {}, issueTicket: async () => 't' })
  assert.deepEqual(await flow.available(), [])
  await assert.rejects(flow.start('classlink'), /not set up/)
  setCleverEnabled(true)
  const withClever = createSchoolSignIn({ apps: rosterVendorApps, fetch: async () => { throw new Error('no call') }, origin: () => 'https://app.example.test', sealState: (d) => JSON.stringify(d), openState: (t) => JSON.parse(t), rosters: {}, issueTicket: async () => 't', clever: true })
  await assert.rejects(withClever.start('clever'), /not set up/)
  setRosterVendorApps(async () => ({ clever: { clientId: 'cid', clientSecret: '' }, classlink: null }))
  assert.deepEqual(await rosterVendorApps(), { clever: null, classlink: null }, 'a client id without its secret is not set up')
  setCleverEnabled(false)
  setRosterVendorApps(null)
})

test('Clever sign-in (its switch on): a button checks its state; a portal launch has none; a code works once; an existing account gets a link hand-off', async () => {
  let tokenCalls = 0
  const fetch = async (url, init = {}) => {
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url === 'https://clever.com/oauth/tokens') {
      tokenCalls += 1
      assert.equal(JSON.parse(init.body).redirect_uri, 'https://app.example.test/oauth/clever')
      return json({ access_token: 'at' })
    }
    if (url === 'https://api.clever.com/v3.0/me') return json({ data: { id: 'u1', district: 'd1', type: 'teacher' } })
    if (url === 'https://api.clever.com/userinfo') return json({ given_name: 'Grace', family_name: 'Hopper' })
    return json({}, 404)
  }
  const seen = []
  let linkNext = false
  const flow = createSchoolSignIn({
    apps: async () => ({ clever: { clientId: 'cid', clientSecret: 'secret' } }),
    fetch,
    origin: () => 'https://app.example.test',
    sealState: (d) => Buffer.from(JSON.stringify(d)).toString('base64url'),
    openState: (t) => JSON.parse(Buffer.from(t, 'base64url').toString()),
    rosters: {
      signInRostered: async (who) => {
        seen.push(who)
        if (linkNext) throw Object.assign(new Error('link'), { code: 'link_account' })
        return { userId: 'acct-u1', role: 'teacher', roles: ['teacher'] }
      },
    },
    issueTicket: async (userId, binding, verifier) => `ticket-for-${userId}-${binding || verifier}`,
    clever: true,
  })
  const started = await flow.start('clever', { binding: 'b1', next: '/classes' })
  const authorize = new URL(started.url)
  assert.equal(authorize.origin + authorize.pathname, 'https://clever.com/oauth/authorize')
  assert.equal(authorize.searchParams.get('redirect_uri'), redirectUriOf('https://app.example.test', 'clever'))
  await assert.rejects(flow.callback('clever', { query: { code: 'c1', state: 'forged' }, cookie: started.cookie }), /another browser/)
  const done = await flow.callback('clever', { query: { code: 'c1', state: authorize.searchParams.get('state') }, cookie: started.cookie })
  assert.equal(done.ticket, 'ticket-for-acct-u1-b1')
  assert.deepEqual(seen[0], { source: 'clever', districtId: 'd1', externalId: 'u1', types: ['teacher'], first: 'Grace', last: 'Hopper', email: null })
  // the Clever Portal or Instant Login: no state, a verifier of its own
  const portal = await flow.callback('clever', { query: { code: 'c2' } })
  assert.ok(portal.verifier)
  // the same code again (a replay from a shared device's history) is refused, never a second ticket
  await assert.rejects(flow.callback('clever', { query: { code: 'c2' } }), (e) => e.code === 'code_used')
  assert.equal(tokenCalls, 2, 'a replayed code is never exchanged')
  // not linked yet: a launch the portal started goes round through start; one started here gets a sealed hand-off, no ticket
  linkNext = true
  assert.deepEqual(await flow.callback('clever', { query: { code: 'c3' } }), { restart: true })
  const again = await flow.start('clever')
  const handoff = await flow.callback('clever', { query: { code: 'c4', state: new URL(again.url).searchParams.get('state') }, cookie: again.cookie })
  assert.equal(handoff.ticket, undefined)
  assert.equal(handoff.restart, undefined)
  assert.deepEqual(flow.openLink(handoff.link), seen.at(-1))
  assert.equal(flow.openLink(started.cookie), null, 'a button state is not a link hand-off')
})

test('the routes and pages are wired: /classes in the app, the join pages outside it, buttons on the sign-in page', () => {
  assert.match(read('web/app/imports/ui/SBRoutes.jsx'), /path="\/classes" element={<PrivateRoute><Classes \/><\/PrivateRoute>}/)
  const main = read('web/app/client/main.jsx')
  for (const path of ['/c/*', '/classes/signed-in', '/schools/sign-in']) assert.ok(main.includes(`path="${path}"`), path)
  assert.match(read('web/app/imports/ui/pages/Login.jsx'), /<SchoolSignInButtons \/>/)
  assert.match(read('web/app/server/main.js'), /import '\.\/roster\/meteor'/)
  // no Clever or ClassLink card in the integrations gallery until each is live in production
  assert.doesNotMatch(read('enterprise/common/integrations-overview.mjs'), /clever|classlink/i)
  // the empty state offers the three ways in, in plain words
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  for (const words of ['Connect your school (ClassLink or your SIS)', 'Upload a picture of your roster', 'Type or paste names', 'My school has authorized using Slatebox for my class.']) assert.ok(page.includes(words), words)
})

test('Copy forward is offered only into the teacher\'s own current classes, and the page says last term is read-only', () => {
  const classes = [
    { classId: 'fall', role: 'teacher', projectId: 'p1', lastTerm: true },
    { classId: 'spring', role: 'teacher', projectId: 'p2' },
    { classId: 'other-fall', role: 'teacher', projectId: 'p3', lastTerm: true },
    { classId: 'gone', role: 'teacher', projectId: 'p4', archived: true },
    { classId: 'co', role: 'coteacher', projectId: 'p5' },
    { classId: 'waiting', role: 'teacher', projectId: null },
  ]
  assert.deepEqual(copyTargets(classes, classes[0]).map((c) => c.classId), ['spring'])
  assert.deepEqual(copyTargets(classes, classes[4]), [], 'a co-teacher copies nothing forward')
  assert.deepEqual(copyTargets(classes, { classId: 'x', role: 'student', projectId: 'p9' }), [])
  assert.deepEqual(copyTargets([classes[0]], classes[0]), [], 'no other class: no button')
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  assert.match(page, /\{targets\.length > 0 && <Button size="small" sx=\{actionSx\} onClick=\{\(\) => setCopying\(true\)\}>Copy forward<\/Button>\}/)
  assert.match(page, /Meteor\.callAsync\('classes\.copyForward', \{ fromClassId: cls\.classId, toClassId: to \}\)/)
  assert.match(page, /This class is from a past term and is read-only\./)
  // the district's switch for students' Google or Microsoft sign-in shows only on a district roster
  assert.match(page, /\{row\.scope === 'district' && <FormControlLabel[^\n]*studentSignIn: e\.target\.checked/)
})

test('the delete question says what goes: the certificates and badges too (owner, 2026-12-23)', () => {
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  const dialog = page.slice(page.indexOf('function DeleteStudentDialog'))
  assert.match(dialog, /slates and answers are deleted, and so are the certificates and badges they earned\. This can&apos;t be undone\./)
  assert.match(dialog, /\{studentSlatesLine\(student\.name, student\.slates\)\}/)
  // a school's student removal erases them; anyone's own account delete (account-rows) still keeps theirs
  assert.match(read('web/app/server/roster/student-removal.mjs'), /await eraseCertificatesOf\(userId\)/)
  assert.doesNotMatch(read('web/app/server/methods/account-rows.js'), /certificate/i)
})

test('every button that deletes a student, now or in 30 days, says that the slates they own go for everyone', () => {
  assert.equal(studentSlatesLine('Maya R.', 3), 'The 3 slates Maya R. owns are deleted for everyone, also the notes classmates added and the presentations made from them.')
  assert.equal(studentSlatesLine('Maya R.', 1), 'The 1 slate Maya R. owns is deleted for everyone, also the notes classmates added and the presentations made from it.')
  assert.equal(studentSlatesLine('Maya R.', 0), 'Maya R. owns no slates.')
  assert.equal(studentSlatesLine('Maya R.'), 'Slates Maya R. owns are deleted for everyone, also the notes classmates added and the presentations made from them.', 'a server that does not say how many')
  const words = /A slate (a student owns|they own) is deleted for everyone then, also the notes classmates added and the presentations made from it\./
  for (const said of [DISCONNECT_QUESTION, stoppedNote({ people: 1, of: 2 }).after, missingNote({ sourceLabel: 'ClassLink', count: 1, of: 2 }).after,
    waitingNote({ on: '2026-12-04T10:00:00Z', peopleCount: 1, people: ['Maya R'] }).after, removeFromClassQuestion('Maya R.', { joined: true })]) assert.match(said, words)
  // one student taken out, a roster disconnected (by its button, or as gone): the certificates go too, and it is said
  for (const said of [DISCONNECT_QUESTION, missingNote({ sourceLabel: 'ClassLink', count: 1, of: 2 }).after, removeFromClassQuestion('Maya R.', { joined: true })]) assert.match(said, /in 30 days, and so are the certificates and badges they earned\./)
  // a teacher who deletes their account, and this server's administrator who lets such classes end
  assert.match(CLASSES_END, words)
  assert.match(read('web/app/imports/ui/pages/Classes.jsx'), /deleted 30 days later\. \$\{WORK_GOES_FOR_ALL\} Nothing ends until you say so\./)
  // nothing of theirs is deleted here
  for (const student of [{ ownAccount: true, joined: true }, { joined: false }]) assert.doesNotMatch(removeFromClassQuestion('Maya R.', student), /deleted/)
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  assert.match(page, /window\.confirm\(removeFromClassQuestion\(s\.name, s\)\)\) run\(\(\) => Meteor\.callAsync\('classes\.removeStudent'/)
  assert.match(page, /window\.confirm\(disconnectWords\(row\)\)\) act\('disconnect'/)
})

test('the presentations that go are said before: how many, the titles of the reader\'s own, and only how many are somebody else\'s', () => {
  assert.equal(presentationsLine(undefined, 'their slates'), '')
  assert.equal(presentationsLine({ names: ['Essay'], others: 0 }, 'their slates'), '1 presentation you made from their slates goes with them: Essay.')
  assert.equal(presentationsLine({ names: ['A', 'B'], others: 1 }, 'their slates'), '2 presentations you made from their slates go with them: A and B. So does 1 somebody else made.')
  assert.equal(presentationsLine({ names: [], others: 2 }, 'their slates'), '2 presentations somebody else made from their slates go with them.')
  const seven = { names: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], others: 0 }
  assert.match(endClassLines({ students: 2, presentations: seven }).presentations, /^7 presentations you made from slates that go with the class go with them: A, B, C, D, E and 2 more\.$/)
  assert.deepEqual(endClassAll({ presentations: seven }), [{ what: 'presentations', names: seven.names }])
  assert.equal(endClassLines({ students: 2 }).presentations, null)
  assert.match(removeFromClassQuestion('Maya R.', { presentations: { names: ['Essay'], others: 0 } }), /1 presentation you made from their slates goes with them: Essay\.$/)
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  assert.match(page, /presentationsLine\(student\.presentations, 'their slates'\)/)
  assert.match(page, /lines\.slates, lines\.presentations, lines\.last/)
  assert.match(read('web/app/imports/ui/pages/Trash.jsx'), /presentations made from it, also those other people made/)
})

test('a stopped sync: the card says how many people and which classes, that it is normal at the end of a term, that nothing happens until confirmed, and what confirming does', () => {
  const note = stoppedNote({ people: 4, of: 8, classCount: 3, classes: [{ name: 'Biology', people: 3 }, { name: 'Art', people: 1 }] })
  assert.equal(note.title, 'Your roster no longer lists 4 of 8 people in 3 classes')
  assert.deepEqual([note.classes, note.more], [['Biology: 3 people', 'Art: 1 person'], 1])
  assert.match(note.text, /normal at the end of a term.*nothing is removed or deleted until you confirm/)
  assert.match(stoppedNote({ people: 1, of: 48, recent: 10 }).text, /^10 more people left in the last 7 days\. .*Everyone else still/)
  assert.doesNotMatch(note.text, /7 days/)
  assert.match(note.after, /^When you confirm, .*30 days later.*Teachers keep their accounts/)
  assert.equal(stoppedNote({ people: 1, of: 1 }).title, 'Your roster no longer lists 1 of 1 person')
  assert.deepEqual([removeStoppedLabel(1), removeStoppedLabel(4)], ['Confirm for 1 person', 'Confirm for 4 people'])
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  assert.match(page, /window\.confirm\(REMOVE_STOPPED_QUESTION\)\) onRemove\(\)/)
  assert.match(page, /'rosters\.confirmRemoval', row\.stopped\.key/)
})

test('districts a vendor stopped listing: the server\'s administrator reads which, and what confirming does', () => {
  const note = missingNote({ sourceLabel: 'ClassLink', count: 60, of: 61, names: ['Elm', 'Oak'] })
  assert.deepEqual([note.title, note.lines, note.more], ['ClassLink no longer lists 60 of 61 districts', ['Elm', 'Oak'], 58])
  assert.match(note.after, /deleted in 30 days/)
  assert.match(read('web/app/imports/ui/pages/Classes.jsx'), /'rosters\.confirmDistricts', one\.source, one\.key/)
})

test('teachers\' own lists that wait: the server\'s administrator reads counts and days, no name, and lets exactly those end', () => {
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  assert.match(page, /'rosters\.confirmOwnLists', one\.key/)
  assert.match(page, />\{busy \? 'Ending…' : 'These may end'\}</)
  assert.match(page, /Nothing ends until you say so\./)
})

test('people who are out: the card says they are kept until someone confirms, what confirming does, and offers to put them back', () => {
  const day = (on) => on.slice(0, 10)
  const waiting = { on: '2026-12-04T10:00:00Z', peopleCount: 3, people: ['Maya R', 'Leo S'], classCount: 1, classes: ['Biology'] }
  const note = waitingNote(waiting, {}, day)
  assert.deepEqual([note.title, note.lines, note.more], ['No longer in your roster: 3 people and 1 class', ['Biology', 'Maya R', 'Leo S'], 1])
  assert.match(note.text, /since 2026-12-04\..*nothing is deleted until you confirm/)
  assert.match(note.after, /30 days later.*put them back/)
  assert.match(waitingNote(waiting, { disconnected: true }, day).title, /^This roster is disconnected/)
  assert.equal(deletingNote({ ...waiting, classCount: 0, classes: [] }, day).title, 'To be deleted from 2026-12-04: 3 people')
  // the sweep deletes the students' accounts only (retention.mjs sweepDue)
  for (const text of [note.after, deletingNote(waiting, day).text, read('docs/classes.md')]) assert.match(text, /Teachers keep their accounts\./)
  // what they had beside their class is promised only while it can come back
  for (const say of [(group) => waitingNote(group, {}, day).after, (group) => deletingNote(group, day).text]) {
    assert.match(say({ ...waiting, sharesBack: true }), /Shares, names on slates and projects come back too if they return within 30 days\.$/)
    assert.doesNotMatch(say({ ...waiting, sharesBack: false }), /Shares/)
  }
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  assert.match(page, /window\.confirm\(CONFIRM_GONE_QUESTION\)\) send\(`gone \$\{group\.key\}`, 'rosters\.confirmGone', group\.key\)/)
  assert.match(page, /'rosters\.putBack', key/)
})

test('students put back whose class is not known are named, with what gives them their places', () => {
  assert.equal(unplacedNote([]), '')
  assert.equal(unsureNote([]), '')
  assert.match(unsureNote(['Maya R']), /^1 student is back in the class their work was in: Maya R\. If they were in other classes too, .*your roster lists them\.$/)
  assert.match(unplacedNote(['Maya R']), /^1 student can sign in again, .*: Maya R\. They have their places again as soon as your roster lists them/)
  assert.match(unplacedNote(Array.from({ length: 23 }, (_, i) => `Kid ${i}`)), / and 3 more\./)
})

test('a roster that never comes whole: the card says since when, and what the school can do', () => {
  const note = partialNote({ since: '2026-12-01T10:00:00Z' }, (on) => on.slice(0, 10))
  assert.match(note.text, /^Since 2026-12-01, .*nobody who left is removed/)
  assert.match(note.after, /support.*every list/)
  assert.match(partialNote({ since: '2026-12-01T10:00:00Z', file: true }).after, /^Export/)
})

test('the window before a class ends: what happens now, in 30 days, and which of the teacher\'s slates go', () => {
  const none = { count: 0, names: [] }
  const many = endClassLines({ students: 24, ownAccounts: ['Robin O.'], slates: { count: 7, names: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] } })
  assert.equal(many.now, 'Now: its 24 students are signed out and lose access to the class.')
  assert.match(many.later, /^In 30 days: their accounts and work are deleted, and so are the certificates and badges they earned\. /)
  assert.equal(many.shared, 'On the slates that go with the class, what people outside can open stops now: links, published presentations and library items. Slates that stay yours keep theirs.')
  assert.equal(many.links, 'The link that shares the class\'s project, and invitations nobody has accepted yet, stop working now.')
  assert.equal(many.own, 'Robin O. keeps their own account and slates.')
  assert.equal(many.slates, '7 of your slates go with the class then, because a student wrote on them or may have: A, B, C, D, E and 2 more. If you delete the team before then, they go at once. Your other slates in it move to My slates.')
  const one = endClassLines({ students: 1, slates: { count: 1, names: ['Plan'] } })
  assert.equal(one.now, 'Now: its student is signed out and loses access to the class.')
  assert.equal(one.own, null)
  assert.match(one.slates, /^One of your slates goes with the class then, because a student wrote on it or may have: Plan\. If you delete the team before then, it goes at once\. /)
  const empty = endClassLines({ students: 0, slates: none })
  assert.equal(empty.later, 'In 30 days: the class is deleted.')
  assert.match(empty.slates, /stay yours/)
  assert.match(endClassLines({ students: 2, ownAccounts: ['Robin O.', 'Kim R.'], slates: none }).own, /^Robin O\. and Kim R\. keep /)
})

test('the window before a class ends: every name a line leaves out is behind Show all', () => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
  assert.deepEqual(endClassAll({ slates: { count: 7, names } }), [{ what: 'slates', names }])
  assert.deepEqual(endClassAll({ slates: { count: 5, names: names.slice(0, 5) }, course: { title: 'Cells', out: names, others: [] } }), [{ what: 'steps', names }])
  assert.deepEqual(endClassAll({ slates: { count: 5, names: names.slice(0, 5) } }), [])
  assert.deepEqual(endClassAll(undefined), [])
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Classes.jsx', import.meta.url), 'utf8')
  assert.match(page, /endClassAll\(said\)\.map\(\(list\) => <ShowAll /)
  assert.ok(page.includes('{open ? `Show fewer ${what}` : `Show all ${names.length} ${what}`}'), 'with two lists open, each button says which one')
  // the same words as the window that deletes one student
  assert.ok(page.includes('and so are the certificates and badges they earned.'))
  for (const line of ['links', 'course', 'steps', 'others']) assert.ok(page.includes(`lines.${line}`), `the window leaves out ${line}`)
})

test('the window before a class ends: a course of the teacher\'s stays theirs, and each step that does not simply stay is named', () => {
  const none = { count: 0, names: [] }
  const said = (course) => endClassLines({ students: 2, slates: none, course: { title: 'Cells', out: [], others: [], ...course } })
  assert.equal(said({}).links, null, 'the link is the course\'s, and goes on')
  const whole = said({})
  assert.equal(whole.course, 'Your course "Cells" stays yours: it keeps working as a project of its own, with the slates its steps use.')
  assert.equal(whole.steps, null)
  assert.equal(whole.others, null)
  assert.equal(whole.slates, 'Your other slates in it stay yours: they move to My slates.')
  assert.equal(said({ out: ['Lab'] }).steps, 'One of its steps leaves the course, because its slate goes with the class: Lab.')
  assert.equal(said({ out: ['Lab', 'Quiz'] }).steps, '2 of its steps leave the course, because their slates go with the class: Lab and Quiz.')
  assert.equal(said({ others: [{ step: 'Map', owner: 'Sam Park' }] }).others, 'Its step "Map" uses a slate that belongs to Sam Park: it stays in the course as long as they leave it there.')
  assert.equal(said({ others: [{ step: 'Map', owner: 'Sam Park' }, { step: 'Key', owner: 'Kim R.' }] }).others, '2 of its steps use slates that belong to others: Map (Sam Park) and Key (Kim R.). Each stays in the course as long as its owner leaves it there.')
  assert.equal(endClassLines({ students: 2, slates: none }).course, null)
})

test('the class\'s name has to be typed as it is, and a class from a school\'s list says where it ends', () => {
  assert.equal(classNameTyped(' Room  4 ', 'Room 4'), true)
  for (const typed of ['', 'room 4', 'Room', 'Room 44', undefined]) assert.equal(classNameTyped(typed, 'Room 4'), false)
  assert.equal(classNameTyped('', ''), false)
  assert.equal(endsElsewhereNote('Clever'), 'This class comes from your school\'s list (Clever). It ends when the list no longer has it.')
  assert.match(endedNote({ on: '2026-12-27T12:00:00Z', until: '2027-01-26T12:00:00Z' }), /^You ended this class on December 27, 2026\. It is deleted on January 26, 2027, /)
})
