// Who came by a project's link (server/projects/arrivals.mjs), and the one place that reads it (project-access.mjs
// slateProjectRole): a person in a page is there by the link they opened before, for as long as that link stands.
// Run: node --import ./scripts/one-engine.mjs --test scripts/project-arrivals.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { projectWorld } from './project-test-stores.mjs'
import { ARRIVAL_DAYS } from '../web/app/server/projects/arrivals.mjs'

const DAY = 24 * 60 * 60 * 1000
const PAGE = { inPage: true }

// Ana's project with one slate of hers, and its link. eve is in another team, gus is a guest account.
async function world({ link = 'editor', ...options } = {}) {
  let at = Date.parse('2026-12-23T12:00:00Z')
  const w = projectWorld({ clock: () => new Date(at), ...options })
  w.claims.add('ana:canAddSlates')
  const ana = w.person('ana')
  const drive = (await w.core.create(ana, { name: 'Plans' })).projectId
  const slate = await w.slate('one', 'ana', drive)
  const keyNow = async () => (await w.projectAccess.findOne({ projectId: drive, kind: 'link' }))?.accessKey ?? null
  const share = async (role, more = {}) => { await w.core.share(ana, drive, { link: role, ...more }); return keyNow() }
  const role = (userId, options = PAGE, board = slate) => w.access.slateProjectRole(board, userId && { _id: userId }, options)
  const key = await share(link)
  return { ...w, ana, drive, slate, share, role, key, later: (ms) => { at += ms } }
}
const come = (w, userId, key = w.key) => w.arrivals.arrived(userId, w.drive, key)

test('a person in a page has the role of the link they came by; before that, nothing', async () => {
  for (const link of ['viewer', 'commenter', 'editor']) {
    const w = await world({ link })
    for (const who of ['eve', 'gus']) {
      assert.equal(await w.role(who), null)
      await come(w, who)
      assert.equal(await w.role(who), link, `${who} by a ${link} link`)
    }
    assert.equal(await w.role('fay'), null, 'somebody else gets nothing by it')
    assert.equal(await w.role(null), null, 'nor does somebody with no account')
  }
})

test('a door that does not say a person in a page asks gets their own right, and so does a token', async () => {
  const w = await world()
  await come(w, 'eve')
  assert.equal(await w.role('eve', {}), null)
  assert.equal(await w.role('eve', { token: true }), null)
  assert.equal(await w.role('eve', { token: true, inPage: true }), null, 'a token never rides on it, whatever its door says')
  assert.equal(await w.access.roleFor({ _id: 'eve' }, w.drive), null, "the project's own actions never read it")
})

test('the link switched off, made new, lowered and raised: the row follows it at the next question', async () => {
  const w = await world()
  await come(w, 'eve')
  assert.equal(await w.share('viewer'), w.key, 'lowered: the same key')
  assert.equal(await w.role('eve'), 'viewer')
  await w.share('editor')
  assert.equal(await w.role('eve'), 'editor')
  const made = await w.share('editor', { rotate: true })
  assert.notEqual(made, w.key)
  assert.equal(await w.role('eve'), null, 'a new key: they have to open the new link')
  await come(w, 'eve', made)
  assert.equal(await w.role('eve'), 'editor')
  await w.share('none')
  assert.equal(await w.role('eve'), null)
  await w.share('editor')
  assert.equal(await w.role('eve'), null, 'switched on again is another link')
})

test('an old or wrong key beside a good row, and a good key beside an old row, give what the good key gives alone', async () => {
  const w = await world({ link: 'commenter' })
  await come(w, 'eve')
  for (const linkKey of ['a-key-that-never-was-here', '']) assert.equal(await w.role('eve', { ...PAGE, linkKey }), 'commenter', `with "${linkKey}"`)
  const made = await w.share('commenter', { rotate: true })
  assert.equal(await w.role('eve', { ...PAGE, linkKey: w.key }), null, 'both are old')
  assert.equal(await w.role('eve', { ...PAGE, linkKey: made }), 'commenter')
  assert.equal(await w.role('gus', { ...PAGE, linkKey: made }), 'commenter', 'no row at all')
})

test('a row never takes from what somebody has of their own, and never makes a manager', async () => {
  const w = await world({ link: 'viewer' })
  await w.core.share(w.ana, w.drive, { userId: 'eve', role: 'editor' })
  await come(w, 'eve')
  assert.equal(await w.role('eve'), 'editor')
  await w.core.share(w.ana, w.drive, { userId: 'eve', role: 'none' })
  assert.equal(await w.role('eve'), 'viewer', 'the link is still open to them, as to anyone')
  await w.projectAccess.updateOne({ projectId: w.drive, kind: 'link' }, { $set: { role: 'manager' } })
  assert.equal(await w.role('eve'), 'editor')
})

test('a class someone is off the roster of, a read-only archive and a student\'s slate: a row gives what the key gives', async () => {
  const cases = [
    { name: 'off the roster', access: { heldDrives: async (userId) => (userId === 'eve' ? { size: 1, has: () => true } : null) }, gives: null },
    { name: 'a student\'s slate, no reach', access: { slateReach: async () => 'none' }, gives: null },
    { name: 'a student\'s slate, by a grant', access: { slateReach: async () => 'grants' }, gives: 'editor' },
    { name: 'an archive', lastTerm: true, gives: 'viewer' },
  ]
  for (const { name, access, lastTerm, gives } of cases) {
    const w = await world({ access })
    if (lastTerm) await w.projects.updateOne({ _id: w.drive }, { $set: { lastTerm: true } })
    assert.equal(await w.role('eve', { linkKey: w.key }), gives, `${name}, the key`)
    await come(w, 'eve')
    assert.equal(await w.role('eve'), gives, `${name}, the row`)
  }
})

test('the key is worked out once for a question: the second look at a student\'s slate has the same one', async () => {
  let looks = 0
  const w = await world({ access: { slateReach: async () => 'grants' } })
  await come(w, 'eve')
  const { findOne } = w.arrivalRows
  w.arrivalRows.findOne = async function counted(...args) { looks += 1; return findOne.apply(this, args) }
  assert.equal(await w.role('eve'), 'editor')
  assert.equal(looks, 1)
})

test('30 days without a visit and the row counts no more; a visit starts them again, asking does not', async () => {
  const w = await world()
  await come(w, 'eve')
  w.later((ARRIVAL_DAYS - 1) * DAY)
  assert.equal(await w.role('eve'), 'editor')
  w.later(DAY)
  assert.equal(await w.role('eve'), null, 'an open page that kept asking has not made it last longer')
  await come(w, 'eve')
  w.later((ARRIVAL_DAYS - 1) * DAY)
  assert.equal(await w.role('eve'), 'editor')
})

test('one row for a person and a project; past the limit the one visited longest ago goes', async () => {
  const w = await world({ mostArrivals: 3 })
  await Promise.all([come(w, 'eve'), come(w, 'eve'), come(w, 'eve')])
  assert.equal(await w.arrivalRows.countDocuments({}), 1)
  await come(w, 'gus')
  for (const id of ['b', 'c']) { w.later(1000); await w.arrivals.arrived('eve', id, 'some-key') }
  w.later(1000)
  await come(w, 'eve')
  w.later(1000)
  await w.arrivals.arrived('eve', 'd', 'some-key')
  assert.deepEqual((await w.arrivalRows.find({ userId: 'eve' }).toArray()).map((row) => row.projectId).sort(), ['c', 'd', w.drive].sort(), 'b was visited longest ago')
  assert.equal(await w.role('gus'), 'editor', "nobody else's goes for it")
})

test('the key itself is nowhere in the row', async () => {
  const w = await world()
  await come(w, 'eve')
  const [row] = w.arrivalRows.docs()
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'at', 'digest', 'projectId', 'userId'])
  assert.ok(!JSON.stringify(row).includes(w.key))
  // the same key for another project gives another digest: rows cannot be compared
  await w.arrivals.arrived('eve', 'other', w.key)
  assert.notEqual(w.arrivalRows.docs()[1].digest, row.digest)
})

test('what is not an account, a project or a key writes nothing', async () => {
  const w = await world()
  for (const [userId, projectId, key] of [[null, w.drive, w.key], ['', w.drive, w.key], ['eve', null, w.key], ['eve', { $ne: 1 }, w.key], ['eve', w.drive, null], ['eve', w.drive, { $ne: 1 }], ['x'.repeat(200), w.drive, w.key]]) await w.arrivals.arrived(userId, projectId, key)
  assert.equal(await w.arrivalRows.countDocuments({}), 0)
})

test('the rows go with the project, and with the account', async () => {
  const w = await world()
  await come(w, 'eve')
  await come(w, 'gus')
  await w.core.personGone('gus')
  assert.deepEqual(w.arrivalRows.docs().map((row) => row.userId), ['eve'])
  await w.core.remove(w.ana, w.drive)
  assert.equal(await w.arrivalRows.countDocuments({}), 0)
})

test('a page of the project opened with its key is remembered; a wrong key, a view of your own and a token are not', async () => {
  const w = await world({ link: 'commenter' })
  const rows = async () => (await w.arrivalRows.find({}).toArray()).map((row) => row.userId).sort()
  await w.core.get(w.person('eve'), w.drive, { linkKey: w.key })
  assert.deepEqual(await rows(), ['eve'])
  const refused = async (id, linkKey) => { try { await w.core.get(w.person('fay'), id, { linkKey }) } catch (error) { return [error.status, error.message] } return null }
  assert.deepEqual(await refused(w.drive, 'a-key-that-never-was-here'), await refused('no-such-project', w.key), 'a failed try and a missing project answer alike')
  await assert.rejects(w.core.get(w.token('fay'), w.drive, { linkKey: w.key }))
  await w.core.get(w.ana, w.drive, { linkKey: w.key })
  await w.core.share(w.ana, w.drive, { userId: 'cy', role: 'commenter' })
  await w.core.get(w.person('cy'), w.drive, { linkKey: w.key })
  assert.deepEqual(await rows(), ['eve'], 'somebody whose own role is as much needs none')
  await w.core.share(w.ana, w.drive, { userId: 'ben', role: 'viewer' })
  await w.core.get(w.person('ben'), w.drive, { linkKey: w.key })
  assert.deepEqual(await rows(), ['ben', 'eve'], 'the link gives more than viewing')
})

test('by a folder it is its project; and a row that cannot be written keeps nobody out', async (t) => {
  const w = await world()
  const folder = await w.core.create(w.ana, { name: 'Inside', parentId: w.drive })
  await w.access.arrive({ _id: 'eve' }, folder.projectId, w.key)
  assert.equal(await w.role('eve'), 'editor')
  await w.access.arrive(null, w.drive, w.key)
  await w.access.arrive({ _id: 'gus' }, w.drive, null)
  assert.equal((await w.arrivalRows.find({}).toArray()).length, 1)
  const said = t.mock.method(console, 'error', () => {})
  w.arrivalRows.updateOne = async () => { throw new Error(`refused ${w.key}`) }
  assert.ok(await w.core.get(w.person('gus'), w.drive, { linkKey: w.key }))
  assert.equal(said.mock.callCount(), 1)
  assert.ok(!said.mock.calls[0].arguments.join(' ').includes(w.key), 'the log never holds a key')
})
