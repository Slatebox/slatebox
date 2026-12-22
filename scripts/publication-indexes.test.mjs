// Every publication reads by an index (2026-12-11 posture audit, speed P1-6, edges B16). Without one, each
// subscription is a collection scan (and its observer re-reads it). Covered here:
//   - every Meteor.publish in server/publications.js has a row below: the shapes of its selectors, or why it needs
//     no index (by _id, a fixed catalog), so a new publication fails here until its reads are listed;
//   - each shape is covered by a declared index (server/indexes/all.mjs) whose leading keys are the shape's equality
//     fields (any order), then its sort or range field; or by a createIndex named here in another file;
//   - the demand and live readout's guestViews read (timestamp, newest first: edges B16).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { toSpec } from '../web/app/server/indexes/ensure.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// [collection, equality fields, then (optional) the one sort or range field]
const PUBLICATION_READS = {
  'CONSTANTS.publications.slateAccess': [['slateAccess', ['userId']], ['slateAccess', ['owningUserId']], ['slateAccess', ['slateId']]],
  'CONSTANTS.publications.tags': { none: 'the seeded tag catalog (a few dozen rows)' },
  'CONSTANTS.publications.aiContent': [['aiContent', ['aid']], ['aiContent', ['aid', 'aiDerived']]],
  'CONSTANTS.publications.slateOperationRuns': [['slateOperationRuns', ['slateShareId'], 'revision'], ['slateOperationRuns', ['slateShareId'], 'createdAt']],
  'CONSTANTS.publications.iconPacks': { none: 'icon pack headers (icons left out), a few rows: their own first, then others by name, 500 in all' },
  null: { none: 'the signed-in account, by _id' },
  'CONSTANTS.publications.users.me': { none: 'by _id' },
  'CONSTANTS.publications.shareableSlate': { none: 'by _id' },
  'CONSTANTS.publications.messages': [['messages', ['userId', 'type'], 'timestamp'], ['messages', ['slateShareId', 'type'], 'timestamp']],
  'CONSTANTS.publications.comments': [['comments', ['slateId'], 'timestamp']],
  'CONSTANTS.publications.collaboration': [['collaboration', ['slateId'], 'dated']],
  'CONSTANTS.publications.organizations': { none: 'by _id' },
  'CONSTANTS.publications.orgUsers': [['users', ['orgId']], ['users', ['teams.orgId']]],
  TEAM_PEOPLE: [['users', ['orgId']], ['users', ['teams.orgId']]],
  'CONSTANTS.publications.orgUsersForGuest': [['users', ['orgId']], ['users', ['teams.orgId']], ['comments', ['slateId'], 'timestamp']],
  'CONSTANTS.publications.claims': { none: 'the fixed claims catalog' },
  'CONSTANTS.publications.permissions': [['permissions', ['orgId']]],
  'CONSTANTS.publications.approvalRequests': [['approvalRequests', ['type', 'slateId', 'userId']]],
  'CONSTANTS.publications.transcripts': [['transcripts', ['slateShareId'], 'timestamp']],
  "'organizationSettings'": [['organizationSettings', ['orgId']]],
}

// Other reads the audit named: admin.growth's demand and live readout (growth/live-readout.mjs).
const OTHER_READS = [['guestViews', [], 'timestamp']]

// Indexes made outside server/indexes that cover a read above (each checked to still be there).
const ELSEWHERE = [
  { collection: 'users', key: { orgId: 1, 'scim.userNameKey': 1 }, file: 'web/app/server/scim/meteor.js', call: "users().createIndex({ orgId: 1, 'scim.userNameKey': 1 })" },
]

const declared = [...ALL_INDEXES.map(toSpec), ...ELSEWHERE]

/** An index covers [collection, equality, range]: its first keys are the equality fields, then the range field. */
function covers(index, [collection, equality, range]) {
  if (index.collection !== collection) return false
  const keys = Object.keys(index.key)
  const head = keys.slice(0, equality.length)
  if (head.length !== equality.length || !equality.every((field) => head.includes(field))) return false
  return !range || keys[equality.length] === range
}

function publicationNames(source) {
  return [...source.matchAll(/Meteor\.publish\(\s*([^,\n]+),/g)].map((match) => match[1].trim())
}

test('every publication in server/publications.js has its reads listed here', () => {
  const names = publicationNames(read('web/app/server/publications.js'))
  assert.ok(names.length >= 18, `found ${names.length}`)
  assert.deepEqual([...names].sort(), Object.keys(PUBLICATION_READS).sort())
})

test('every listed read has an index whose leading keys cover it', () => {
  const missing = []
  for (const [name, reads] of Object.entries(PUBLICATION_READS)) {
    if (!Array.isArray(reads)) {
      assert.ok(reads.none?.length > 5, `${name}: say why it needs no index`)
      continue
    }
    for (const shape of reads) if (!declared.some((index) => covers(index, shape))) missing.push(`${name} ${JSON.stringify(shape)}`)
  }
  for (const shape of OTHER_READS) if (!declared.some((index) => covers(index, shape))) missing.push(JSON.stringify(shape))
  assert.deepEqual(missing, [])
})

test('the indexes made elsewhere are still made there', () => {
  for (const { file, call } of ELSEWHERE) assert.ok(read(file).includes(call), `${file}: ${call}`)
})

test('the coverage check is not vacuous', () => {
  const only = (key) => [{ collection: 'messages', key }]
  const shape = ['messages', ['userId', 'type'], 'timestamp']
  assert.ok(covers(only({ type: 1, userId: 1, timestamp: -1 })[0], shape), 'equality fields in any order')
  assert.ok(!covers(only({ userId: 1, timestamp: -1 })[0], shape), 'a missing equality field')
  assert.ok(!covers(only({ userId: 1, type: 1 })[0], shape), 'no sort field')
  assert.ok(!covers(only({ timestamp: -1, userId: 1, type: 1 })[0], shape), 'the sort field first')
  assert.ok(!covers({ collection: 'comments', key: { userId: 1, type: 1, timestamp: -1 } }, shape), 'another collection')
  // the new publication indexes are what makes these reads covered
  const without = ALL_INDEXES.map(toSpec).filter((index) => !['transcripts', 'aiContent', 'guestViews'].includes(index.collection) || index.name === 'launch_guest_receipt')
  assert.ok(!without.some((index) => covers(index, ['transcripts', ['slateShareId'], 'timestamp'])))
  assert.ok(!without.some((index) => covers(index, ['guestViews', [], 'timestamp'])))
})

test('the publications\' new indexes are declared, by name', () => {
  const names = ALL_INDEXES.map(toSpec).map((index) => `${index.collection}.${index.name}`)
  for (const name of ['transcripts.pub_slate_transcripts', 'aiContent.pub_agent_request', 'collaboration.pub_slate_edits', 'users.pub_team_members', 'permissions.pub_team_permissions', 'organizationSettings.pub_team_settings', 'approvalRequests.pub_slate_approvals', 'guestViews.pub_guest_views_recent']) {
    assert.ok(names.includes(name), name)
  }
  assert.deepEqual(ALL_INDEXES.map(toSpec).find((index) => index.name === 'pub_guest_views_recent').key, { timestamp: -1 })
})
