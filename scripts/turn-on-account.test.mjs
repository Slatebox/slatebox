// "Turn on" in Admin: who may, for which accounts, and what it does and leaves alone.
// Run: node --test scripts/turn-on-account.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { WHY_NOT, turnOnRule, turnOnWords, turnedOffBy } from '../web/app/imports/api/common/turned-off-account.mjs'
import { createTurnOnAccount } from '../web/app/server/teams/turn-on-account.mjs'

const OFF = { isDisabled: true, disabledBy: 'scim', disabledAt: new Date(0) }
const person = (_id, more = {}) => ({ _id, emails: [{ address: `${_id}@local.invalid`, verified: true }], ...more })

function server({ selfHosted = true, directories = [], handedOver = [], changedMeanwhile = false, gone = [], deleting = () => false } = {}) {
  const users = new Map([
    person('nia', OFF),
    person('ola', { ...OFF, orgId: 'crew' }),
    person('pia', { ...OFF, orgId: 'crew', scimRemovedAt: new Date(0) }),
    person('lin', { ...OFF, scim: { orgId: 'press' } }),
    person('tom', { ...OFF, classroom: { student: true } }),
    person('sub', { ...OFF, rosterHolder: true }),
    person('mia', { orgId: 'crew' }),
  ].map((user) => [user._id, user]))
  const did = []
  const core = createTurnOnAccount({
    isAdmin: async (id) => id === 'root',
    selfHosted: () => selfHosted,
    refuse: (code, words) => Object.assign(new Error(words), { code }),
    store: {
      user: async (id) => users.get(id) || null,
      userByEmail: async (email) => [...users.values()].find((user) => user.emails[0].address === email) || null,
      turnedOff: async (limit) => [...users.values()].filter((user) => user.isDisabled).slice(0, limit),
      directoryTeams: async () => directories,
      teamNames: async (ids) => Object.fromEntries(ids.filter((id) => !gone.includes(id)).map((id) => [id, { crew: 'Printers Guild', press: 'Letterpress' }[id]])),
      handedOver: async (ids) => new Set(ids.filter((id) => handedOver.includes(id))),
      turnOn: async (id, modifier) => {
        if (changedMeanwhile) return false
        for (const key of Object.keys(modifier.$unset)) delete users.get(id)[key]
        did.push(['on', id])
        return true
      },
      intoTeam: async (orgId, write) => (deleting(orgId) ? null : write()),
      rejoining: async (id, orgId) => { did.push(['rejoining', id, orgId]) },
      membersChanged: async (orgId) => { did.push(['members', orgId]) },
      record: async (entry) => { did.push(['log', entry]) },
    },
  })
  return { core, users, did }
}

test('the rule: a self-hosted server, an account that is off, a person\'s own, and no directory; in doubt, no', () => {
  const account = { off: true, student: false, person: true }
  const here = { selfHosted: true, directoryConnected: false }
  assert.deepEqual(turnOnRule(account, here), { canTurnOn: true, why: null })
  assert.equal(turnOnRule(account, { ...here, selfHosted: false }), null, 'never on Slatebox Cloud')
  assert.equal(turnOnRule({ ...account, off: false }, here), null)
  assert.equal(turnOnRule({ ...account, student: true }, here).why, 'student')
  assert.equal(turnOnRule({ ...account, person: false }, here).why, 'not-a-person')
  for (const directoryConnected of [true, undefined, null]) assert.deepEqual(turnOnRule(account, { ...here, directoryConnected }), { canTurnOn: false, why: 'directory' })
})

test('an account in no team: it is on again, the log has its line, no seat is counted', async () => {
  const { core, users, did } = server()
  assert.deepEqual(await core.turnOn('root', { userId: 'nia' }), { userId: 'nia', on: true, teams: 0 })
  assert.deepEqual(users.get('nia'), person('nia'), 'nothing else of the account changed')
  assert.deepEqual(did, [['on', 'nia'], ['log', { action: 'account.turnedOn', target: { type: 'person', id: 'nia' }, scope: 'server' }]])
})

test('an account still in its team: back in it, and its seats are counted again', async () => {
  const { core, did } = server()
  await core.turnOn('root', { userId: 'ola' })
  assert.deepEqual(did, [['on', 'ola'], ['log', { action: 'account.turnedOn', target: { type: 'person', id: 'ola' }, orgId: 'crew' }], ['members', 'crew']])
})

test('one its directory had taken out: names on slates from then end before it is on', async () => {
  const { core, did } = server()
  await core.turnOn('root', { userId: 'pia' })
  assert.deepEqual(did.slice(0, 2), [['rejoining', 'pia', 'crew'], ['on', 'pia']])
})

test('while their team is being deleted: refused, whenever the deletion begins; a team that is gone is not one they are back in', async () => {
  const words = 'Printers Guild is being deleted right now, so nobody can come back into it. Try again in a few minutes.'
  const first = server({ deleting: () => true })
  await assert.rejects(first.core.turnOn('root', { userId: 'pia' }), { code: 'team_deleting', message: words })
  assert.deepEqual([first.users.get('pia').isDisabled, first.did], [true, []], 'not even the names on slates')
  let asked = 0
  const between = server({ deleting: () => (asked += 1) === 2 })
  await assert.rejects(between.core.turnOn('root', { userId: 'ola' }), { code: 'team_deleting', message: words })
  assert.deepEqual([asked, between.users.get('ola').isDisabled, between.did], [2, true, []])
  assert.equal((await server({ deleting: () => true }).core.turnOn('root', { userId: 'nia' })).on, true, 'in no team: nothing to ask')
  const gone = server({ gone: ['crew'] })
  assert.equal((await gone.core.shown([gone.users.get('ola')])).get('ola').words, turnOnWords())
  assert.deepEqual(await gone.core.turnOn('root', { userId: 'ola' }), { userId: 'ola', on: true, teams: 0 })
})

test('refused, and nothing is changed', async () => {
  const no = async (setup, by, id, code, words) => {
    const { core, users, did } = server(setup)
    const before = structuredClone([...users])
    await assert.rejects(core.turnOn(by, typeof id === 'string' ? { userId: id } : id), (error) => error.code === code && (!words || error.message === words), `${by} ${JSON.stringify(id)} ${code}`)
    assert.deepEqual([[...users], did], [before, []])
  }
  for (const by of ['ola', 'mia', '', null, undefined]) await no({}, by, 'nia', 'forbidden')
  await no({ selfHosted: false }, 'root', 'nia', 'not_available')
  await no({ directories: ['press'] }, 'root', 'nia', 'not_allowed', WHY_NOT.directory)
  for (const both of [{}, { userId: 'nia', email: 'nia@local.invalid' }]) await no({}, 'root', both, 'invalid_request')
  await no({}, 'root', { email: 'nobody@local.invalid' }, 'not_found')
  await no({}, 'root', 'tom', 'not_allowed', WHY_NOT.student)
  await no({}, 'root', 'sub', 'not_allowed')
  await no({}, 'root', 'mia', 'not_off')
  await no({}, 'root', 'nobody', 'not_found')
  await no({ changedMeanwhile: true }, 'root', 'nia', 'not_off')
})

test('what the people list shows: turned-off accounts only, with their sentence', async () => {
  const list = ['nia', 'ola', 'tom', 'mia']
  const free = server()
  const shown = await free.core.shown(list.map((id) => free.users.get(id)))
  assert.deepEqual([...shown], [
    ['nia', { canTurnOn: true, why: null, words: turnOnWords() }],
    ['ola', { canTurnOn: true, why: null, words: 'They can sign in again and are back in Printers Guild. A paid seat counts for them again.' }],
    ['tom', { canTurnOn: false, why: 'student', words: WHY_NOT.student }],
  ])
  assert.equal(turnOnWords([], { handedOver: true }), 'They can sign in again. A paid seat counts only once they’re in a team. Slates that were handed to somebody else stay with them.')
  const gave = server({ handedOver: ['ola'] })
  const about = await gave.core.shown([gave.users.get('nia'), gave.users.get('ola')])
  assert.match(about.get('ola').words, /for them again\. Slates that were handed to somebody else stay with them\.$/)
  assert.doesNotMatch(about.get('nia').words, /handed/, 'only where it happened')
  const cloud = server({ selfHosted: false })
  assert.equal((await cloud.core.shown([cloud.users.get('nia')])).size, 0)
  assert.equal(turnOnWords(['A', 'B', 'C']), 'They can sign in again and are back in A, B and C. A paid seat counts for them again.')
})

test('the directory that turned it off is named when it is known, and only while it is there to turn it on again', async () => {
  const words = async (directories, id) => { const { core, users } = server({ directories }); return (await core.shown([users.get(id)])).get(id) }
  assert.deepEqual(await words(['press'], 'lin'), { canTurnOn: false, why: 'directory', words: 'Turned off by the company directory of Letterpress. Turn it on again there.' })
  assert.equal((await words(['crew'], 'ola')).words, `${turnedOffBy('Printers Guild')} Turn it on again there.`, 'still in the team')
  assert.equal((await words(['press'], 'nia')).words, 'Turned off by your company directory. Turn it on again there.', 'nobody knows which')
  assert.equal((await words(['crew'], 'lin')).words, WHY_NOT.directory, 'another team\'s directory is not named for it')
  assert.equal((await words(['press'], 'tom')).words, WHY_NOT.student)
})

test('by address too, and the list an agent reads: administrators only, turned-off accounts only', async () => {
  const { core, users } = server()
  assert.equal((await core.turnOn('root', { email: 'nia@local.invalid' })).userId, 'nia')
  assert.equal(users.get('nia').isDisabled, undefined)
  await assert.rejects(core.list('mia'), { code: 'forbidden' })
  const { accounts } = await core.list('root')
  assert.deepEqual(accounts.map((a) => [a.userId, a.canTurnOn]), [['ola', true], ['pia', true], ['lin', true], ['tom', false], ['sub', false]])
  assert.deepEqual(accounts[0], { userId: 'ola', name: '', email: 'ola@local.invalid', canTurnOn: true, words: turnOnWords(['Printers Guild']) })
  assert.deepEqual(await server({ selfHosted: false }).core.list('root'), { accounts: [] })
})
