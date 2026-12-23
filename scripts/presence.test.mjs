import assert from 'node:assert/strict'
import test from 'node:test'
import { nameTeammates, presentPeople } from '../web/app/imports/api/common/presence.mjs'
import { guestNameFor, personColour } from '../web/app/imports/api/common/guest-name.mjs'
import { personKeyFor } from '../web/app/server/common/person-key.mjs'

// A peer as the relay reports it, named as the server names them (collaborators.init).
const guest = (clientID, key) => ({ clientID, key, userName: guestNameFor(key), color: personColour(key) })
const named = (clientID, key, userName) => ({ clientID, key, userName, color: personColour(key) })

test('one person on several tabs is one person; this person\'s own other tabs are never someone else', () => {
  const people = presentPeople([guest(2, 'me'), guest(3, 'me'), named(4, 'ada', 'Ada Lovelace'), named(5, 'ada', 'Ada Lovelace')], 'me')
  assert.deepEqual(people.map((p) => p.userName), ['Ada Lovelace'])
  assert.deepEqual(people[0].clientIDs, [4, 5])
  assert.equal(people[0].key, 'ada')
  assert.equal(people[0].guest, false)
})

test('a guest has the same name for every viewer, whatever order each saw them in, and it is the name on their pointer', () => {
  const a = guest(1, 'key-a')
  const b = guest(2, 'key-b')
  const c = guest(3, 'key-c')
  // Three viewers, each seeing the others in a different order (the reproduction in the review).
  const fromA = presentPeople([b, c], 'key-a')
  const fromB = presentPeople([c, a], 'key-b')
  const fromD = presentPeople([b, a, c], 'key-d')
  const nameOf = (people, key) => people.find((p) => p.key === key).userName
  assert.equal(nameOf(fromA, 'key-c'), nameOf(fromB, 'key-c'))
  assert.equal(nameOf(fromA, 'key-c'), nameOf(fromD, 'key-c'))
  assert.equal(nameOf(fromB, 'key-a'), nameOf(fromD, 'key-a'))
  // The name each viewer shows is the presence name itself, which the engine draws on the pointer.
  assert.equal(nameOf(fromD, 'key-c'), c.userName)
  assert.match(c.userName, /^[A-Z][a-z]+ [A-Z][a-z]+ \(guest\)$/)
  assert.ok(fromD.every((p) => p.guest))
})

test('an account named "You" or "Guest" keeps its name and is not taken for a guest', () => {
  const people = presentPeople([named(2, 'k1', 'You'), named(3, 'k2', 'Guest')], 'me')
  assert.deepEqual(people.map((p) => [p.userName, p.guest]), [['You', false], ['Guest', false]])
})

test('a person whose tabs disagree is shown by their account name, whichever tab came first', () => {
  for (const order of [[guest(2, 'k'), named(3, 'k', 'Sam Ray')], [named(3, 'k', 'Sam Ray'), guest(2, 'k')]]) {
    const [person] = presentPeople(order, 'me')
    assert.equal(person.userName, 'Sam Ray')
    assert.equal(person.guest, false)
    assert.deepEqual([...person.clientIDs].sort(), [2, 3])
  }
})

test('a peer with no person key counts once per client', () => {
  const people = presentPeople([{ clientID: 2 }, { clientID: 3 }], 'me')
  assert.equal(people.length, 2)
})

test('the person key is the same on every tab of one account on a slate, differs between people and slates, and does not show the account id', () => {
  const secret = 'test-secret'
  const a1 = personKeyFor({ userId: 'user-a', visitorId: 'tab-1', slate: 's1' }, secret)
  const a2 = personKeyFor({ userId: 'user-a', visitorId: 'tab-2', slate: 's1' }, secret)
  const b = personKeyFor({ userId: 'user-b', slate: 's1' }, secret)
  const v = personKeyFor({ visitorId: 'cookie-1', slate: 's1' }, secret)
  assert.equal(a1, a2)
  assert.notEqual(a1, b)
  assert.notEqual(v, personKeyFor({ visitorId: 'cookie-2', slate: 's1' }, secret))
  // The same person on two slates cannot be linked by their key.
  assert.notEqual(a1, personKeyFor({ userId: 'user-a', slate: 's2' }, secret))
  assert.notEqual(v, personKeyFor({ visitorId: 'cookie-1', slate: 's2' }, secret))
  assert.ok(!a1.includes('user-a'))
  assert.match(a1, /^[A-Za-z0-9_-]{16}$/)
  // A person's colour and a guest's name follow from their key: the same on each of their tabs.
  assert.equal(personColour(a1), personColour(a2))
  assert.equal(guestNameFor(a1), guestNameFor(a2))
  assert.match(personColour(a1), /^#[0-9a-f]{6}$/)
})

test('guest names spread: 200 keys give well over a hundred names', () => {
  const names = new Set(Array.from({ length: 200 }, (_, i) => guestNameFor(`key-${i}`)))
  assert.ok(names.size > 120, `only ${names.size} names`)
})

test('a peer\'s color is one plain color and their name is text, whatever their page sent', () => {
  const colorOf = (color) => presentPeople([{ clientID: 1, key: 'k', userName: 'Ada', color }], 'me')[0].color
  for (const color of ['#2d6cdf', 'teal', 'rgb(1, 2, 3)', 'hsl(120deg 50% 50% / 30%)']) assert.equal(colorOf(color), color)
  for (const color of ['red;x:y', 'red}a{b:c', 'url(x.svg)', '\\75rl(x)', 'red /* x */', 'red\n', '', null, undefined, 7, ['red'], { color: 'red' }])
    assert.equal(colorOf(color), '#999', String(color))
  for (const userName of [{ toString: null, valueOf: null }, ['a'], 7, 'x'.repeat(5000)]) {
    const name = presentPeople([{ clientID: 1, key: 'k', userName, color: 'red' }], 'me')[0].userName
    assert.ok(typeof name === 'string' && name.length <= 200, 'a name never stops the page')
  }
})

test('someone in the team sees a teammate without a name as the team calls them; the engine draws the same', () => {
  const users = [{ clientID: 1, key: 'k1', userName: 'Teammate' }, { clientID: 2, key: 'k2', userName: 'Teammate' }, { clientID: 3, userName: 'Ana' }]
  assert.deepEqual(presentPeople(nameTeammates(users, { k1: 'quiet.person' })).map((p) => p.userName), ['quiet.person', 'Teammate', 'Ana'])
  assert.equal(users[0].userName, 'quiet.person')
  assert.equal(nameTeammates([{ clientID: 1, key: 'constructor', userName: 'Teammate' }], {})[0].userName, 'Teammate')
  assert.equal(nameTeammates([{ clientID: 1, key: 'k1', userName: 'Teammate' }], undefined)[0].userName, 'Teammate')
})

test('someone in the slate\'s call carries their id in the room, so the call can show them in their color; nobody else gains a field', () => {
  const [ana, ben, cy] = presentPeople([
    { clientID: 1, key: 'a', userName: 'Ana', color: '#7a2f55', videoParticipantId: 's1' },
    { clientID: 2, key: 'a', userName: 'Ana', color: '#7a2f55', videoParticipantId: 's2' },
    { clientID: 3, key: 'b', userName: 'Ben', color: '#1f4f5a', videoParticipantId: null },
    { clientID: 4, key: 'c', userName: 'Cy', color: '#45601f', videoParticipantId: { not: 'an id' } },
  ])
  assert.deepEqual(ana.callIds, ['s1', 's2'])
  assert.equal('callIds' in ben, false)
  assert.equal('callIds' in cy, false)
})
