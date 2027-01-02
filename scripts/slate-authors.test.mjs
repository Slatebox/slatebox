/* eslint-disable no-underscore-dangle */
// A slate card names the slate's owner, never the viewer: on a shared project the cards used to read
// the viewer's own name (DisplaySlates' UserName called getUserName, which ignores its argument and
// names Meteor.user()). The server now names each slate's owner (slate-authors.mjs) by the library's
// author rule: the profile name only, never another person's email address.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { AUTHOR_FIELDS, GUEST_AUTHOR, authorNameOf, withAuthorNames } from '../web/app/server/common/slate-authors.mjs'
import { slateAuthorLabel } from '../web/app/imports/ui/components/slateAuthorLabel.mjs'
import { UNNAMED_AUTHOR } from '../web/app/imports/api/common/library-model.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

const viewer = { _id: 'viewer', profile: { firstName: 'Vera', lastName: 'Viewer' }, emails: [{ address: 'vera@example.com' }] }
const owner = { _id: 'owner', profile: { firstName: 'Olga', lastName: 'Owner' }, emails: [{ address: 'olga@example.com' }] }
const noName = { _id: 'quiet', profile: {}, emails: [{ address: 'quiet.person@example.com' }] }
const guest = { _id: 'guest1', isAnonymous: true, profile: { firstName: 'Shown' } }

const lookup = (people) => {
  const calls = []
  const findUsers = async (ids, fields) => { calls.push({ ids, fields }); return people.filter((u) => ids.includes(u._id)) }
  return { findUsers, calls }
}

test('a shared project lists each slate under its owner, not the viewer', async () => {
  const { findUsers, calls } = lookup([viewer, owner])
  const slates = [{ shareId: 'a', userId: 'owner' }, { shareId: 'b', userId: 'viewer' }, { shareId: 'c', userId: 'owner' }]
  const named = await withAuthorNames(slates, { viewerId: 'viewer', findUsers })
  assert.deepEqual(named.map((s) => s.authorName), ['Olga Owner', 'Vera Viewer', 'Olga Owner'])
  // One lookup for the page, each owner once, names only.
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].ids.sort(), ['owner', 'viewer'])
  assert.deepEqual(calls[0].fields, AUTHOR_FIELDS)
  assert.equal(slates[0].authorName, undefined, 'the input slates are not changed')
})

test('another person is never named by their email address', () => {
  assert.equal(authorNameOf(noName, 'viewer'), UNNAMED_AUTHOR)
  assert.ok(!authorNameOf(noName, 'viewer').includes('quiet'))
  // Only the viewer's own slate may use the start of their own address, as their cards always did.
  assert.equal(authorNameOf(noName, 'quiet'), 'quiet.person')
})

test('in the slate\'s team, a teammate without a name reads as on the team\'s slates; nobody else is told more', async () => {
  const inTeam = (person, orgId, more = {}) => ({ ...person, orgId, teams: [{ orgId, owner: false, ...more }] })
  const quiet = inTeam(noName, 'team1')
  const nameFor = async (looking, { slate = { userId: 'quiet', orgId: 'team1' }, by = quiet } = {}) =>
    (await withAuthorNames([slate], { viewerId: looking?._id ?? null, viewer: looking, findUsers: lookup([by]).findUsers }))[0].authorName
  assert.equal(await nameFor(inTeam(viewer, 'team1')), 'quiet.person')
  assert.equal(await nameFor({ ...viewer, orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team1' }] }), 'quiet.person', 'whichever team they have open')
  for (const [why, looking] of [
    ['another team', inTeam(viewer, 'team2')], ['no team', viewer], ['nobody', null],
    ['turned off in it', { ...viewer, orgId: 'team2', teams: [{ orgId: 'team2' }, { orgId: 'team1', disabled: true }] }],
    ['a student', inTeam({ ...viewer, classroom: { student: true } }, 'team1', { role: 'student' })],
    ['a co-teacher of one class', inTeam(viewer, 'team1', { role: 'coteacher' })],
  ]) assert.equal(await nameFor(looking), UNNAMED_AUTHOR, why)
  assert.equal(await nameFor(inTeam(viewer, 'team1'), { slate: { userId: 'quiet' } }), UNNAMED_AUTHOR, 'a slate of no team')
  assert.equal(await nameFor(inTeam(viewer, 'team1'), { by: inTeam(noName, 'team2') }), UNNAMED_AUTHOR, 'an owner who has left the team')
  assert.equal(await nameFor(inTeam(viewer, 'team1'), { by: { ...quiet, classroom: { student: true } } }), UNNAMED_AUTHOR, 'a student\'s address says nothing')
  assert.match(app('server/methods/slates.js'), /viewerId: user\._id,\s*viewer: user,/)
})

test('guests, missing owners and blank names', async () => {
  assert.equal(authorNameOf(guest, 'viewer'), GUEST_AUTHOR)
  assert.equal(authorNameOf(null, 'viewer'), GUEST_AUTHOR)
  assert.equal(authorNameOf({ _id: 'x', profile: { firstName: '  ', lastName: 'Solo' } }), 'Solo')
  const { findUsers } = lookup([])
  const named = await withAuthorNames([{ shareId: 'gone', userId: 'deleted' }], { viewerId: 'viewer', findUsers })
  assert.equal(named[0].authorName, UNNAMED_AUTHOR)
  const none = lookup([])
  assert.deepEqual(await withAuthorNames([], { viewerId: 'viewer', findUsers: none.findUsers }), [])
  assert.equal(none.calls.length, 0, 'an empty page looks nobody up')
})

test('a name is one line of at most a hundred letters a part', () => {
  assert.equal(authorNameOf({ _id: 'x', profile: { firstName: 'Ana\n\n Maria', lastName: ' Lima\r\n' } }), 'Ana Maria Lima')
  assert.equal(authorNameOf({ _id: 'x', profile: { firstName: 'a'.repeat(5000), lastName: '😀'.repeat(300) } }), `${'a'.repeat(100)} ${'😀'.repeat(100)}`)
  assert.equal(authorNameOf({ _id: 'x', profile: { firstName: '\n'.repeat(200_000) } }), UNNAMED_AUTHOR)
})

test('the card shows the server name and never gives someone else’s slate the viewer’s name', () => {
  const own = () => 'Vera Viewer'
  assert.equal(slateAuthorLabel({ userId: 'owner', authorName: 'Olga Owner' }, 'viewer', own), 'Olga Owner')
  assert.equal(slateAuthorLabel({ userId: 'owner' }, 'viewer', own), '')
  assert.equal(slateAuthorLabel({ userId: 'viewer' }, 'viewer', own), 'Vera Viewer')
})

test('the list method names owners and the card reads that name', () => {
  const method = app('server/methods/slates.js')
  assert.match(method, /withAuthorNames\(slates, \{\s*viewerId: user\._id,/)
  // Restated (My courses, 2026-12-05): the counts may also carry courseSlates (My slates' Course slates chip)
  // (2026-12-22: each named row leaves the server's own fields out on the way: presentation-private.mjs slateWithoutServerFields)
  assert.match(method, /return \{ slates: named\.map\(\(slate\) => \(\{ \.\.\.slateWithoutServerFields\(slate\), \.\.\.\(openTo\.get\(slate\._id\) && \{ openTo: openTo\.get\(slate\._id\) \}\) \}\)\), counts: \{ total: cnt[ ,]/)
  const cards = app('imports/ui/components/DisplaySlates.jsx')
  assert.match(cards, /slateAuthorLabel\(slate, Meteor\.userId\(\), getUserName\)/)
  assert.doesNotMatch(cards, /getUserName\(slateUserId\)/, 'getUserName names the viewer, whatever it is passed')
  assert.doesNotMatch(cards, /function UserName\(/)
})
