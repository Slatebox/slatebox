// Who reads what of a team's look: its full members all that is in use, who manages it also what was taken out of it; a student or a co-teacher of a class the colors, the fonts and
// the slate style, which their slates are drawn with; anybody else nothing. The real methods, feed and actions, on an
// in-memory database.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/team-look-read.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'

const { Meteor, db } = meteor
Meteor.settings.public.baseUrl = 'https://slatebox.example'
Meteor.settings.teams = { multi: true }
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
const { buildClientManifest } = await import('../web/app/server/actions/client-render.mjs')
meteor.mock('server/exec/meteor', { createMeteorExec: ({ registry }) => ({ manifest: buildClientManifest(registry) }), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: () => null })
await import('../web/app/server/publications.js')
await import('../web/app/server/methods/organizationSettings.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { defaultPreset } = await import('../web/app/imports/api/common/brandSettings.mjs')

const at = { orgId: 'A', createdAt: 1, updatedAt: 2 }
const STYLE = { background: { activeType: 'color', colorValue: '#fdf6e3' }, categoryFont: 'Headings', categoryFontSize: 24, noteFont: 'Inter', noteFontSize: 14, categoryStyles: [{ backgroundColor: '#aa3322', foregroundColor: '#ffffff' }], noteStyles: [{ backgroundColor: '#eeeeee', foregroundColor: '#111111' }], presentationMenuBgColorKey: '#222222', presentationControlsColorKey: '#ffffff' }
const KIT = [
  { _id: 'color', type: 'color', value: { name: 'Brick', value: '#aa3322', role: 'primary' }, ...at },
  { _id: 'color-out', type: 'color', value: { name: 'Taken out', value: '#00aa55', role: null }, deleted: true, ...at },
  { _id: 'logo', type: 'logo', value: { logoType: 'squareLogo', name: 'crest.png', url: 'https://files.example/ana/crest.png' }, uploadedAt: 5, ...at },
  { _id: 'logo-out', type: 'logo', value: { logoType: 'primaryLogo', name: 'old.png', url: 'https://files.example/ana/old.png' }, deleted: true, ...at },
  { _id: 'font', type: 'typography', value: { name: 'Headings', value: 'Lora' }, ...at },
  { _id: 'style', type: 'preset', intentionId: 'default', value: STYLE, ...at },
  // from before one style stood for every slate, and an item of no kind the kit has
  { _id: 'style-old', type: 'preset', intentionId: 'retro', value: STYLE, ...at },
  { _id: 'other', type: 'shades', value: { any: 'thing' }, ...at },
]
const ALL = KIT.map((one) => one._id).sort(), LOOK = ['color', 'font', 'style']
const inA = (more) => ({ orgId: 'A', teams: [{ orgId: 'A', via: 'roster', ...more }] })
const FULL = { member: inA({ via: 'invite' }), 'from before memberships': { orgId: 'A' } }
const MANAGES = { owner: { ...inA({ via: 'invite', owner: true }), isOrgOwner: true }, 'an admin': { ...inA({ via: 'invite' }), admin: true } }
const CLASS = {
  'their own account, in a class': inA({ role: 'student' }),
  'a co-teacher': inA({ role: 'coteacher' }),
  'a student account': { ...inA({ role: 'student' }), classroom: { student: true, ageBand: 'under13' } },
  // the account is a student's even where its membership does not say so
  'a student account, no role kept': { ...inA({}), classroom: { student: true, ageBand: '13-17' } },
}
const NOBODY = {
  'turned off in A': { orgId: 'A', teams: [{ orgId: 'A', via: 'invite', disabled: true }] },
  'turned off': { ...inA({ via: 'invite' }), isDisabled: true },
  'a guest': { orgId: 'A', isAnonymous: true, teams: [] },
  'somebody of B': { orgId: 'B', teams: [{ orgId: 'B', via: 'invite' }] },
}
const M = 'organizationSettings.'
const WAYS = {
  getAll: (ctx) => meteor.call(M + 'getAll', ctx),
  getByQuery: (ctx) => meteor.call(M + 'getByQuery', ctx, {}),
  'each by its id': async (ctx) => (await Promise.all(KIT.map((one) => meteor.call(M + 'get', ctx, one._id)))).filter(Boolean),
  feed: async (ctx) => (await meteor.subscribe('organizationSettings', ctx)).docs,
}
async function world({ admin = false, ...who }) {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'School A' }, { _id: 'B', name: 'B' }])
  await db.organizationSettings.insertMany(structuredClone(KIT))
  if (admin) await db.permissions.insertOne({ _id: 'p', userId: 'who', orgId: 'A', claimId: CONSTANTS.claims.admin._id })
  await db.users.insertOne({ _id: 'who', emails: [{ address: 'who@x.example', verified: true }], profile: {}, isAnonymous: false, ...structuredClone(who) })
}
const ctx = () => ({ userId: 'who', connection: { id: `c${Math.random()}`, clientAddress: '127.0.0.1', httpHeaders: {}, onClose() {} } })
const read = (way) => WAYS[way](ctx()).catch((error) => { assert.equal(error.error, 'not-authorized'); return [] })
const ids = (rows) => rows.map((one) => one._id).sort()
const callers = (who) => [{ kind: who.isAnonymous ? 'guest' : 'person', userId: 'who', scopes: [...API_TOKEN_SCOPES] }, ...(who.isAnonymous ? [] : [{ kind: 'agent', userId: 'who', tokenId: 't', scopes: [...API_TOKEN_SCOPES] }])]

for (const way of Object.keys(WAYS)) {
  test(`${way}: a full member reads all that is in use; who manages it also what was taken out, to put it back`, async () => {
    const inUse = ALL.filter((id) => !id.endsWith('-out'))
    for (const [group, seen] of [[FULL, inUse], [MANAGES, way === 'getByQuery' ? inUse : ALL]]) for (const [name, who] of Object.entries(group)) {
      await world(who)
      const rows = await read(way)
      assert.deepEqual(ids(rows), seen, name)
      for (const row of rows) assert.deepEqual(row, KIT.find((one) => one._id === row._id), name)
    }
  })
  test(`${way}: who is there by a class reads what a slate is drawn with, and no logo`, async () => {
    for (const [name, who] of Object.entries(CLASS)) {
      await world(who)
      const rows = await read(way)
      assert.deepEqual(ids(rows), LOOK, name)
      assert.deepEqual(defaultPreset(rows).value, STYLE, `${name}: a new slate starts as it did`)
      assert.deepEqual(rows.find((one) => one._id === 'font').value, { name: 'Headings', value: 'Lora' }, name)
      assert.doesNotMatch(JSON.stringify(rows), /crest|old\.png|files\.example|Taken out|uploadedAt/, name)
    }
  })
  test(`${way}: anybody else reads nothing`, async () => {
    for (const [name, who] of Object.entries(NOBODY)) { await world(who); assert.deepEqual(await read(way), [], name) }
  })
}

test('a row of the class\'s look holds only what a slate takes from it', async () => {
  await world(CLASS['a co-teacher'])
  await db.organizationSettings.updateMany({}, { $set: { userId: 'ana', note: 'for the board only', 'value.note': 'for the board only' } })
  for (const way of Object.keys(WAYS)) {
    const rows = await read(way)
    assert.equal(rows.length, 3, way)
    assert.doesNotMatch(JSON.stringify(rows), /board only|ana/, way)
  }
})

test('brand.get, in the app and by an agent: the same three answers', async () => {
  const kit = async (caller) => (await registry.run(caller, 'brand.get', {})).body
  const all = async (group) => {
    const out = []
    for (const [name, who] of Object.entries(group)) { await world(who); for (const caller of callers(who)) await (caller.kind === 'agent' && keepTokens(db, caller)); for (const caller of callers(who)) out.push([`${name}, ${caller.kind}`, await kit(caller).catch((error) => ({ refused: error.code }))]) }
    return out
  }
  for (const [name, body] of await all({ ...FULL, ...MANAGES })) assert.deepEqual([body.colors.length, body.logo?.url, body.style.headingFont], [1, 'https://files.example/ana/crest.png', 'Lora'], name)
  // (a student account has no token that acts)
  const answered = await all(CLASS), student = ([name]) => /^a student account.*, agent$/.test(name)
  assert.deepEqual(answered.filter(student).map(([, body]) => body), [{ refused: 'unauthorized' }, { refused: 'unauthorized' }])
  for (const [name, body] of answered.filter((one) => !student(one))) assert.deepEqual([body.hasKit, body.colors.length, body.logo, body.style.headingFont, body.style.background], [true, 1, null, 'Lora', '#fdf6e3'], name)
  for (const [name, body] of await all(NOBODY)) assert.deepEqual(body.refused ? [] : [body.colors, body.logo, body.style], body.refused ? [] : [[], null, null], name)
})

test('the look asked for by a page that shows another team than the one open now is refused; one that names none is answered as before', async () => {
  await world(FULL[Object.keys(FULL)[0]])
  const ask = (...page) => meteor.call(M + 'getByQuery', ctx(), {}, ...page).then((rows) => rows.length, (error) => error.error)
  const all = await ask()
  assert.ok(all > 0)
  assert.deepEqual([await ask({ teamId: 'A' }), await ask({ teamId: 'B' }), await ask({ teamId: null })], [all, 'team_switched', 'team_switched'])
})

test('a page names the team it shows wherever it asks for the kit', () => {
  const root = new URL('../web/app/imports/', import.meta.url), found = []
  for (const file of readdirSync(root, { recursive: true }).filter((name) => /\.(js|jsx|mjs)$/.test(name))) {
    for (const [line] of readFileSync(new URL(file, root), 'utf8').matchAll(/^.*(?:callAsync|callForTeam)\(.*$/gm)) if (/'brand\.(?:get|apply)'|'canvasConversation\.teamKit'/.test(line)) found.push([file.replaceAll('\\', '/'), /callForTeam\((?:'brand\.get'|actionId)|teamKit', shareId, \{ teamId: pageTeam\(\) \}/.test(line)])
  }
  assert.deepEqual(found.sort(), [['api/client/chatFacilitation.js', true], ['ui/components/design/useDesignTalk.jsx', true]])
  const asks = []
  for (const file of readdirSync(root, { recursive: true }).filter((name) => /^(?:api\/client|ui)\/.*\.(js|jsx|mjs)$/.test(name))) {
    for (const [call] of readFileSync(new URL(file, root), 'utf8').matchAll(/\w+\(\s*CONSTANTS\.methods\.organizationSettings\.get\w*,?[^)]*/g)) asks.push([file, /^callForTeam|teamId: pageTeam/.test(call)])
  }
  assert.deepEqual(asks.sort(), [['api/client/createSlate.js', true], ['api/client/createSlate.js', true], ['api/client/teamSlateStyle.js', true]])
})

test('only who manages the kit changes it: everybody else is refused by the server, and nothing of it changes', async () => {
  const kit = async () => (await db.organizationSettings.find({}).toArray()).sort((a, b) => (a._id < b._id ? -1 : 1))
  const TRIES = {
    'a color changed': [`${M}save`, { _id: 'color', type: 'color', value: { name: 'Mine', value: '#000000', role: null }, orgId: 'A' }],
    'a color added': [`${M}save`, { _id: 'new', type: 'color', value: { name: 'Mine', value: '#000000', role: null }, orgId: 'A' }],
    'a logo taken out': [`${M}save`, { _id: 'logo', type: 'logo', value: { logoType: 'squareLogo', name: '', url: null }, deleted: true, orgId: 'A' }],
    'the style reset': [`${M}deletePreset`, { intentionId: 'default', orgId: 'A' }],
  }
  for (const [kind, who] of Object.entries({ ...FULL, ...CLASS, ...NOBODY })) for (const [what, [name, input]] of Object.entries(TRIES)) {
    await world(who)
    const before = await kit()
    await assert.rejects(async () => meteor.call(name, ctx(), input), (error) => ['not-authorized', 'team_switched'].includes(error.error), `${kind}: ${what}`)
    assert.deepEqual(await kit(), before, `${kind}: ${what}`)
  }
  for (const [kind, who] of Object.entries(MANAGES)) for (const [what, [name, input]] of Object.entries(TRIES)) {
    await world(who)
    const before = await kit()
    await meteor.call(name, ctx(), input)
    assert.notDeepEqual(await kit(), before, `${kind}: ${what}`)
  }
})

test('asked for nobody, the reads behind every team right answer nobody, never the first account there is', async () => {
  await world(MANAGES.owner)
  const { teamPerson } = await import('../web/app/server/common/team-person.js')
  const { readAll, readOne } = await import('../web/app/server/common/known-read.js')
  // the driver as Meteor opens it (ignoreUndefined): a field that is undefined is left out of the query
  const raw = db.users, { find, findOne } = raw, kept = (query) => Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined))
  Object.assign(raw, { find: (query, ...more) => find.call(raw, kept(query), ...more), findOne: (query, ...more) => findOne.call(raw, kept(query), ...more) })
  try {
    assert.equal((await teamPerson('who'))?.isAdmin, true)
    for (const nobody of [undefined, null, '']) assert.equal(await teamPerson(nobody), null, String(nobody))
    assert.equal(await readOne(Meteor.users, { _id: undefined }, { _id: 1 }), undefined)
    assert.deepEqual(await readAll(Meteor.users, { orgId: 'A', _id: undefined }, { _id: 1 }), [])
  } finally { Object.assign(raw, { find, findOne }) }
})
