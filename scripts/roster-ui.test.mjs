// Slatebox Classes in the browser and the routes (web/app/imports/ui/classes, pages/Classes.jsx,
// pages/ClassJoin.jsx, server/roster/school-signin.mjs): class links and cards read from the
// address, the sign-in fragment, plain words for every refusal, the IT note, the school sign-in
// buttons only for vendors that are set up, idempotent code exchange, the state check, and no
// Clever or ClassLink card in the integrations gallery.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classLine, copyTargets, itNote, newVerifier, readClassLink, readFragment, signInProblem, startUrl, SIGNIN_PROBLEMS } from '../web/app/imports/ui/classes/school-signin.mjs'
import { createSchoolSignIn, redirectUriOf } from '../web/app/server/roster/school-signin.mjs'
import { setRosterVendorApps, rosterVendorApps } from '../web/app/server/roster/vendor-apps.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('class links, cards and the sign-in fragment are read from the address; a next is always this site', () => {
  assert.deepEqual(readClassLink('/c/K7Q4MZ', '#k=abc'), { kind: 'code', code: 'K7Q4MZ', secret: 'abc' })
  assert.deepEqual(readClassLink('/c/card/id123', '#s=xyz'), { kind: 'card', cardId: 'id123', secret: 'xyz' })
  assert.deepEqual(readClassLink('/c', ''), { kind: 'typed' })
  assert.deepEqual(readFragment('#ticket=t&next=//evil.example'), { ticket: 't', verifier: '', link: '', next: '/classes' })
  assert.equal(readFragment('#link=sealed.mac').link, 'sealed.mac')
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
  for (const word of ['Clever', 'ClassLink', 'OneRoster', 'PowerSchool', 'never demographics', 'https://app.example.test/classes']) assert.ok(note.includes(word), word)
})

test('school sign-in: no vendor app, no button and a "not set up yet" refusal', async () => {
  setRosterVendorApps(null)
  assert.deepEqual(await rosterVendorApps(), { clever: null, classlink: null })
  const flow = createSchoolSignIn({ apps: rosterVendorApps, fetch: async () => { throw new Error('no call') }, origin: () => 'https://app.example.test', sealState: (d) => JSON.stringify(d), openState: (t) => JSON.parse(t), rosters: {}, issueTicket: async () => 't' })
  assert.deepEqual(await flow.available(), [])
  await assert.rejects(flow.start('clever'), /not set up/)
  setRosterVendorApps(async () => ({ clever: { clientId: 'cid', clientSecret: '' }, classlink: null }))
  assert.deepEqual(await rosterVendorApps(), { clever: null, classlink: null }, 'a client id without its secret is not set up')
  setRosterVendorApps(null)
})

test('Clever sign-in: a button checks its state; a portal launch has none; a code works once; an existing account gets a link hand-off', async () => {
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
  // the school address already has an account: a sealed hand-off, no ticket
  linkNext = true
  const handoff = await flow.callback('clever', { query: { code: 'c3' } })
  assert.equal(handoff.ticket, undefined)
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
  for (const words of ['Connect your school (Clever, ClassLink or your SIS)', 'Upload a picture of your roster', 'Type or paste names', 'My school has authorized using Slatebox for my class.']) assert.ok(page.includes(words), words)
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
  assert.match(page, /\{targets\.length > 0 && <Button size="small" onClick=\{\(\) => setCopying\(true\)\}>Copy forward<\/Button>\}/)
  assert.match(page, /Meteor\.callAsync\('classes\.copyForward', \{ fromClassId: cls\.classId, toClassId: to \}\)/)
  assert.match(page, /This class is from a past term and is read-only\./)
  // the district's switch for students' Google or Microsoft sign-in shows only on a district roster
  assert.match(page, /\{row\.scope === 'district' && <FormControlLabel[^\n]*studentSignIn: e\.target\.checked/)
})
