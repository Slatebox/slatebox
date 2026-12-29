// What a page is sent of its person's team: a student or a co-teacher of a class the few fields their pages read; a full
// member as before; anybody else nothing. And the pages are read here: a field of the team they start to use is listed below
// first, with who needs it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/team-record-read.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, db } = meteor
Meteor.settings.teams = { multi: true }
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
for (const key of ['server/presence/publication', 'server/agents/suggestions-publication', 'server/learn/in-flight']) meteor.mock(key, {})
await import('../web/app/server/publications.js')
await import('../web/app/server/methods/organizations.js')
const { classTeamFields } = await import('../web/app/server/teams/shown-team.mjs')

const TEAM = {
  _id: 'A', name: 'School A', createdOn: 1, createdByUserId: 'ana', updatedAt: 2,
  agentPolicy: { agent: true, phrases: ['payroll'] }, cloudConnect: { dailyMicros: 5 }, live: { on: true }, pictureSearch: 'off', recipesOff: true, joinRequests: 'off',
  scim: { recipientId: 'ana' }, teamImport: { state: 'confirmed' }, classroom: { teacherId: 'ana' },
  business: { status: 'active', source: 'stripe', members: 5, customerId: 'cus', subscriptionId: 'sub' }, customerId: 'cus', planType: 'old',
  comesLater: 'a field nobody has yet',
}
const inA = (more) => ({ orgId: 'A', teams: [{ orgId: 'A', via: 'roster', ...more }] })
const CLASS = {
  'their own account, in a class': inA({ role: 'student' }), 'a co-teacher': inA({ role: 'coteacher' }),
  'a student account': { ...inA({ role: 'student' }), classroom: { student: true, ageBand: 'under13' } },
}
const NOBODY = {
  'turned off in A': { orgId: 'A', teams: [{ orgId: 'A', via: 'invite', disabled: true }] }, 'turned off': { ...inA({ via: 'invite' }), isDisabled: true },
  'a guest': { orgId: 'A', isAnonymous: true, teams: [] }, 'in no team': { orgId: null, teams: [] },
}
async function sent(who) {
  meteor.resetDb()
  await db.organizations.insertOne(structuredClone(TEAM))
  await db.users.insertOne({ _id: 'who', emails: [], profile: {}, isAnonymous: false, ...structuredClone(who) })
  const [feed] = (await meteor.subscribe('organizations', { userId: 'who' })).docs
  const asked = await meteor.call('organizations.get', { userId: 'who', connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {}, onClose() {} } })
  assert.deepEqual(asked ?? undefined, feed, 'both ways say the same')
  return feed
}

test('who is there by a class is sent the team\'s name and day, and no field besides', async () => {
  for (const [name, who] of Object.entries(CLASS)) assert.deepEqual(await sent(who), { _id: 'A', name: 'School A', createdOn: 1 }, name)
})

test('a full member is sent what they were', async () => {
  for (const who of [inA({ via: 'invite' }), { orgId: 'A' }]) {
    const { customerId, planType, business: { customerId: _c, subscriptionId, ...business }, ...rest } = TEAM
    assert.deepEqual(await sent(who), { ...rest, business })
  }
})

test('anybody else is sent nothing', async () => {
  for (const [name, who] of Object.entries(NOBODY)) assert.equal(await sent(who), undefined, name)
})

// Every field of the team's record a page reads or asks by, and who needs it.
const READ = {
  _id: 'class', name: 'class',
  createdOn: 'class', // Team settings › General shows the day to everyone in the team
  business: 'full', // the sections it opens are an admin's; the Business card asks the server for its own words (business.offer)
  deletionBegunAt: 'full', // Main.jsx: only the team's owner is told (components/teams/delete-outcome.mjs followBegun)
}
// Where a whole record is handed on: read there, and what is read is in READ.
const HANDED_ON = { 'ui/Main.jsx': 1 }
const PARTS = { 'ui/pages/TeamSettings.jsx': ['TeamName', 'DeleteTeam'] } // of the same file, by the same name
test('the list for a class is what their pages read', () => {
  const root = new URL('../web/app/', import.meta.url), found = new Map(), handed = {}
  for (const folder of ['imports/ui', 'imports/api/client', 'client', '../../enterprise/client']) for (const name of readdirSync(new URL(folder, root), { recursive: true }).filter((one) => /\.(jsx?|mjs)$/.test(one))) {
    const source = readFileSync(new URL(`${folder}/${name}`, root), 'utf8'), file = `${folder.replace('imports/', '')}/${name}`
    const add = (field) => found.set(field, [...(found.get(field) ?? []), file])
    // each use: what it asks by ({ field: … }), what is read of it at once, or the name it is kept under
    for (const { index } of source.matchAll(/\bOrganizations\.find\w*\(/g)) {
      const open = source.indexOf('(', index)
      let end = open, depth = 0
      do { if (source[end] === '(') depth += 1; if (source[end] === ')') depth -= 1; end += 1 } while (depth && end < source.length)
      for (const [, field] of source.slice(open, end).matchAll(/[{,]\s*(\w+):/g)) add(field)
      const at = source.slice(end).match(/^\??\.(\w+)/), before = source.slice(0, index), kept = before.match(/(?:const|let)\s+(\w+)\s*=\s*(?:useTracker\(\s*\(\)\s*=>\s*)?(?:[\w.()?&\s]*\?\s*)?$/)
      if (at) add(at[1])
      else if (kept) for (const use of source.matchAll(new RegExp(`(?<![\\w'"\`/-])(?<!(?<!\\.\\.)\\.)${kept[1]}(?![\\w'"\`-])(?:\\??\\.(\\w+))?`, 'g'))) {
        // name.field; a plain yes or no; or handed on under the same name to a part of the same file. Anything else ({ live } = org, org['live'],
        // ...org, the whole of it to another file) could read a field nobody sees here
        const said = source.slice(source.lastIndexOf('\n', use.index) + 1, source.indexOf('\n', use.index)), to = source.slice(use.index + use[0].length), from = source.slice(0, use.index)
        const plain = /(?:const|let)\s+$/.test(from) || /^\s*&&/.test(to) || (/(?:if \(|!)$/.test(from) && /^\)/.test(to))
        if (use[1]) add(use[1])
        else if (!plain && !(PARTS[file] ?? []).some((part) => said.includes(`<${part} ${kept[1]}={${kept[1]}}`) || said.startsWith(`function ${part}({ ${kept[1]} = null,`))) assert.fail(`${file}: what is read of the team's record there is not seen by this test: ${said.trim()}`)
      }
      else if (/\bteam: $/.test(before)) handed[file] = (handed[file] ?? 0) + 1
      else if (!/\(await $/.test(before)) assert.fail(`${file}: how the team's record is read there is not known to this test: ${source.slice(index - 60, end + 20)}`)
    }
  }
  assert.deepEqual([...found.keys()].filter((field) => !(field in READ)), [], JSON.stringify([...found]))
  assert.deepEqual(Object.keys(READ).filter((field) => !found.has(field)), [], 'nothing reads it any more')
  assert.deepEqual(handed, HANDED_ON)
  for (const [, field] of readFileSync(new URL('imports/ui/components/teams/delete-outcome.mjs', root), 'utf8').match(/export function followBegun[\s\S]*?\n}/)[0].matchAll(/\bteam\??\.(\w+)/g)) assert.ok(field in READ, field)
  assert.deepEqual(['_id', ...Object.keys(classTeamFields)].sort(), Object.keys(READ).filter((field) => READ[field] === 'class').sort())
})
