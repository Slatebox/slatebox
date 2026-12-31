// The style a slate stands on where it keeps no background of its own, on its canvas and on its card: that of the slate's own team, whichever team
// the person who opens it has open. The server's own methods over a database in memory (meteor-stubs.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/organizationSettings.js')
const { default: teamSlateStyle } = await import('../web/app/imports/api/client/teamSlateStyle.js')
const { Meteor } = await import('meteor/meteor')
const { db } = meteor
const COLOR = { A: '#112233', B: '#445566' }, FONT = { A: 'Lora', B: 'Inter' }, PRESET = { type: 'preset', intentionId: 'default' }
const both = ['A', 'B'].map((orgId) => ({ orgId, via: 'invite', joinedAt: new Date(0) }))
const inTeam = (orgId) => db.users.updateOne({ _id: 'ana' }, orgId ? { $set: { orgId } } : { $unset: { orgId: '' } })
const slate = (id, more = {}) => db.slates.insertOne({ _id: id, shareId: `s${id}`, userId: 'ana', orgId: null, revision: 1, options: { name: 'Plan', isPublic: true }, nodes: [], ...more })
const ask = (userId, query) => meteor.call('organizationSettings.getByQuery', { userId }, query)
const style = async (userId, id) => (await ask(userId, { ...PRESET, ...(id && { slate: `s${id}` }) }))[0]?.value
const color = async (userId, id) => (await style(userId, id))?.background.colorValue
const fonts = async (userId, id) => (await ask(userId, { type: 'typography', slate: `s${id}` })).map((one) => one.value.value)

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', orgId: 'A', teams: both, profile: { firstName: 'Ana' }, emails: [] })
  await db.users.insertOne({ _id: 'cy', orgId: 'B', teams: [both[1]], profile: { firstName: 'Cy' }, emails: [] })
  await db.users.insertOne({ _id: 'solo', teams: [], profile: { firstName: 'Sol' }, emails: [] })
  for (const orgId of ['A', 'B']) {
    await db.organizations.insertOne({ _id: orgId, name: orgId })
    await db.organizationSettings.insertOne({ _id: `s${orgId}`, orgId, ...PRESET, value: { categoryFont: 'Text', categoryStyles: [{ backgroundColor: COLOR[orgId] }], background: { activeType: 'color', colorValue: COLOR[orgId] } } })
    await db.organizationSettings.insertOne({ _id: `t${orgId}`, orgId, type: 'typography', value: { name: 'Text', value: FONT[orgId] } })
  }
})

test('a slate keeps its own team\'s style and fonts while another team is open, or none', async () => {
  await slate('team', { orgId: 'A' })
  for (const open of ['A', 'B', null]) {
    await inTeam(open)
    assert.deepEqual([await color('ana', 'team'), (await style('ana', 'team')).categoryFont, await fonts('ana', 'team')], [COLOR.A, 'Text', [FONT.A]], `with ${open} open`)
  }
})
test('a slate in no team stands on the team it was presented in, else on its owner\'s, for them and for whoever it is shared with', async () => {
  await slate('own')
  assert.deepEqual([await color('ana', 'own'), await color('cy', 'own')], [COLOR.A, COLOR.A])
  await db.slatePresentations.insertOne({ _id: 'p', slateShareId: 'sown', userId: 'ana', orgId: 'B', version: 1, isPublished: true })
  assert.deepEqual([await color('ana', 'own'), await color('cy', 'own')], [COLOR.B, COLOR.B])
})
test('whoever is no full member of that team sees the background and nothing else of its brand kit', async () => {
  await slate('team', { orgId: 'A' })
  await db.users.insertOne({ _id: 'pupil', orgId: 'B', teams: [both[1], { orgId: 'A', via: 'class', role: 'student', joinedAt: new Date(0) }], profile: {}, emails: [] })
  for (const who of ['cy', 'solo', 'pupil', null]) {
    assert.deepEqual(await style(who, 'team'), { background: { activeType: 'color', colorValue: COLOR.A } }, String(who))
    assert.deepEqual(await fonts(who, 'team'), [])
  }
})
test('a pupil and a co-teacher whose class team is open have its whole style on its slates, as they have it without a slate', async () => {
  await slate('team', { orgId: 'A' })
  for (const role of ['student', 'coteacher']) {
    await db.users.insertOne({ _id: role, orgId: 'A', teams: [{ orgId: 'A', via: 'class', role, joinedAt: new Date(0) }], profile: {}, emails: [] })
    assert.deepEqual([await style(role, 'team'), await fonts(role, 'team')], [await style(role), [FONT.A]], role)
    assert.equal((await style(role, 'team')).categoryFont, 'Text')
  }
})
test('a slate they may not read, or not saved yet, says nothing of its team: their own team answers, and nobody without one', async () => {
  await slate('shut', { orgId: 'A', options: { name: 'Shut', isPrivate: true } })
  for (const id of ['shut', 'unsaved']) {
    assert.equal(await color('cy', id), COLOR.B)
    await assert.rejects(ask('solo', { ...PRESET, slate: `s${id}` }), /not-authorized/)
    await assert.rejects(ask(null, { ...PRESET, slate: `s${id}` }), /not-authorized/)
  }
})
test('a slate named with another kind of setting, or none, changes nothing: the open team\'s, and nobody else\'s', async () => {
  await slate('team', { orgId: 'A' })
  assert.deepEqual((await ask('cy', { slate: 'steam' })).map((one) => one.orgId), ['B', 'B'])
  assert.deepEqual(await ask('cy', { type: 'logo', slate: 'steam' }), [])
  assert.equal(await color('ana'), COLOR.A)
  await assert.rejects(ask(null, { slate: 'steam' }), /not-authorized/)
})
test('a team with no style leaves the slate on white, not on the style of the open team', async () => {
  await db.organizationSettings.deleteMany({ orgId: 'A' })
  await slate('team', { orgId: 'A' })
  await inTeam('B')
  assert.deepEqual(await ask('ana', { ...PRESET, slate: 'steam' }), [])
})
test('a page of cards asks once for each team, and for each slate in none', async () => {
  const asked = [], was = { userId: Meteor.userId, callAsync: Meteor.callAsync }
  Meteor.userId = () => 'ana'
  Meteor.callAsync = async (name, query) => { asked.push(query.slate); return [{ ...PRESET, value: { of: query.slate } }] }
  try {
    const cards = [['one', 'A'], ['two', 'A'], ['three', 'B'], ['four', null], ['five', null]].map(([shareId, orgId]) => ({ shareId, orgId }))
    assert.deepEqual((await Promise.all(cards.map(teamSlateStyle))).map((one) => one.of), ['one', 'one', 'three', 'four', 'five'])
    assert.deepEqual(asked, ['one', 'three', 'four', 'five'])
  } finally { Object.assign(Meteor, was) }
})
test('the canvas asks for the style of the slate it opens, and for the open team\'s only for a new one', () => {
  const create = readFileSync('imports/api/client/createSlate.js', 'utf8')
  assert.match(create, /const ofSlate = !isNew && newSlate\.shareId \? \{ slate: newSlate\.shareId \} : \{\}/)
  assert.equal(create.match(/getByQuery,\n\s+\{[^}]*\.\.\.ofSlate \}/g)?.length, 2)
})
