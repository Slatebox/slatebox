// Indexes are declared, not created at every start (2026-12-11 posture audit, speed P1-7). A new index goes in
// web/app/server/indexes/*.mjs, made by one server per build (ensureIndexesOnce); a createIndex call anywhere else
// runs on every server at every start. The calls that were there on 2026-12-11 are counted below, file by file: a
// file may lose calls (move them to server/indexes, then lower its count here) but never gain one, and a file not
// listed has none.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { toSpec } from '../web/app/server/indexes/ensure.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

/** Source files under the given folders (repo-relative, / separated), node_modules and builds left out. */
function sources(folders) {
  const out = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.meteor' || name.startsWith('.')) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(m?js|jsx|ts|tsx)$/.test(name)) out.push(relative(root, path).split('\\').join('/'))
    }
  }
  for (const folder of folders) walk(join(root, folder))
  return out.sort()
}

const FOLDERS = ['web/app/server', 'web/app/imports', 'enterprise']
const DECLARED = 'web/app/server/indexes/'

// createIndex( calls outside server/indexes, 2026-12-11 (after the publications, projects, slate API and sweep
// indexes moved). Lower a count when calls move; never raise one.
const BASELINE = {
  'enterprise/server/connect-hub/meteor.js': 6,
  'enterprise/server/infra/kubernetes/meteor.js': 2,
  'enterprise/server/learn/meteor.js': 4,
  'enterprise/server/live/store.mjs': 16,
  'enterprise/server/live/transcripts.mjs': 3,
  'enterprise/server/live/zoom/sign-in.mjs': 2,
  'enterprise/server/live/zoom/streams.mjs': 6,
  'enterprise/server/meteor.js': 23,
  'enterprise/server/recipes/meteor.js': 1,
  'enterprise/server/synced-cards/meteor.js': 3,
  'enterprise/team-addresses/store.mjs': 10,
  'web/app/server/actions/idempotency.mjs': 1,
  'web/app/server/actions/mount.js': 3,
  'web/app/server/agent-reach/sov-core.mjs': 1,
  'web/app/server/agent-reach/usage-core.mjs': 2,
  'web/app/server/agents/agentTasks.mjs': 2,
  'web/app/server/agents/queue.mjs': 1,
  'web/app/server/agents/suggestions.mjs': 2,
  'web/app/server/ai-control/index.mjs': 2,
  'web/app/server/ai-control/store.mjs': 7,
  'web/app/server/attestations/store.mjs': 3,
  'web/app/server/audit/store.mjs': 9,
  'web/app/server/bootstrap/all.js': 1,
  'web/app/server/classroom/meteor.js': 2,
  'web/app/server/credentials/store.mjs': 2,
  'web/app/server/education/meteor.js': 8,
  'web/app/server/exec/audit.mjs': 4,
  'web/app/server/growth/adoption-core.mjs': 2,
  'web/app/server/growth/funnel-core.mjs': 8,
  'web/app/server/growth/together-core.mjs': 1,
  'web/app/server/infographics/meteor.js': 1,
  'web/app/server/installs/meteor.js': 1,
  'web/app/server/installs/pings-meteor.js': 3,
  'web/app/server/installs/registrations-meteor.js': 3,
  'web/app/server/join-requests/meteor.js': 3,
  'web/app/server/learn/certificates.mjs': 4,
  'web/app/server/learn/public-builder-meteor.js': 5,
  'web/app/server/learn/public-courses-meteor.js': 8,
  'web/app/server/library/demand.mjs': 2,
  'web/app/server/library/meteor.js': 12,
  'web/app/server/licenses/issuer.mjs': 3,
  'web/app/server/licenses/meteor.js': 1,
  'web/app/server/link-protection/meteor.js': 2,
  'web/app/server/lti/meteor.js': 10,
  'web/app/server/metering/meteor.js': 3,
  'web/app/server/migrations/launch-indexes-001.mjs': 1,
  'web/app/server/oauth/meteor.js': 11,
  'web/app/server/passkeys/meteor.js': 3,
  'web/app/server/personal/meteor.js': 1,
  'web/app/server/presence/agentPresence.mjs': 4,
  'web/app/server/profile/store.mjs': 1,
  'web/app/server/rooms/core.mjs': 8,
  'web/app/server/rooms/meteor.js': 1,
  'web/app/server/roster/meteor.js': 9,
  'web/app/server/scim/meteor.js': 5,
  'web/app/server/selfhost-options/meteor.js': 1,
  'web/app/server/shapes/meteor.js': 7,
  'web/app/server/sharing/email-invites-meteor.js': 4,
  'web/app/server/slate-save.js': 1,
  'web/app/server/social-signin/connect.js': 2,
  'web/app/server/sso/index.js': 5,
  'web/app/server/start/meteor.js': 2,
  'web/app/server/startup.js': 3,
  'web/app/server/teams/from-slate-core.mjs': 3,
  'web/app/server/teams/meteor.js': 3,
  'web/app/server/voice/meteor.js': 2,
  'web/app/server/walkthroughs/meteor.js': 4,
}

const count = (text) => (text.match(/createIndex\(/g) || []).length

test('no createIndex call outside server/indexes beyond the 2026-12-11 count', () => {
  const grew = []
  const stale = []
  const seen = new Set()
  for (const file of sources(FOLDERS)) {
    if (file.startsWith(DECLARED)) continue
    const have = count(readFileSync(join(root, file), 'utf8'))
    const allowed = BASELINE[file] ?? 0
    if (have) seen.add(file)
    if (have > allowed) grew.push(`${file}: ${have} createIndex calls (at most ${allowed}): declare the index in ${DECLARED}*.mjs instead`)
    else if (have < allowed) stale.push(`${file}: ${have} now, ${allowed} listed: lower its count in this test`)
  }
  for (const file of Object.keys(BASELINE)) if (!seen.has(file) && BASELINE[file] > 0) stale.push(`${file}: none now: take it out of this test`)
  assert.deepEqual(grew, [])
  assert.deepEqual(stale, [])
})

test('the check is not vacuous: it reads the files that make indexes', () => {
  assert.ok(Object.values(BASELINE).reduce((a, b) => a + b, 0) > 100)
  assert.equal(count('x.createIndex({ a: 1 }); y.createIndex({ b: 1 })'), 2)
  const files = sources(FOLDERS)
  assert.ok(files.includes('web/app/server/startup.js'))
  assert.ok(files.includes('web/app/server/indexes/all.mjs'))
})

test('an unlisted slate page reads slateAccess by an index on slateId (declared, made once per build)', () => {
  // the server page of /canvas/<id> (first-load/link-only-slate.mjs, by the canvas's rule) and canReadSlate
  for (const [file, query] of [['web/app/server/common/slate-open-role.mjs', /listGrants\(\{ slateId: [\w.]+, type: slateVisibility\(slate\) \}\)/],
    ['web/app/server/common/slate-access.js', /readAll\(SlateAccess, \{ slateId: [\w.]+, type: 'unlisted', userId: null \}/]]) {
    assert.match(readFileSync(join(root, file), 'utf8'), query, `${file} still looks unlisted links up by slate`)
  }
  const specs = ALL_INDEXES.map(toSpec).filter((spec) => spec.collection === 'slateAccess' && Object.keys(spec.key)[0] === 'slateId')
  assert.equal(specs.length, 1, 'one declared slateAccess index leads with slateId')
  assert.deepEqual(specs[0].key, { slateId: 1 })
  assert.equal(specs[0].name, 'slate_access_slate')
  assert.equal(specs[0].options.unique, undefined, 'never unique: a slate has several access rows')
})

test("a shared link's address finds its row by an index on accessKey (declared, made once per build)", () => {
  assert.match(readFileSync(join(root, 'web/app/server/common/slate-open-role.mjs'), 'utf8'), /findGrant\(\{ accessKey: key \}\)/, 'the canvas still looks a link up by its key')
  assert.match(readFileSync(join(root, 'web/app/server/first-load/link-only-slate.mjs'), 'utf8'), /await openSlateRole\(/, 'and the server page by the same rule')
  const specs = ALL_INDEXES.map(toSpec).filter((spec) => spec.collection === 'slateAccess' && Object.keys(spec.key)[0] === 'accessKey')
  assert.equal(specs.length, 1)
  assert.deepEqual([specs[0].key, specs[0].name, specs[0].options.sparse, specs[0].options.unique], [{ accessKey: 1 }, 'slate_access_key', true, undefined])
})

test('the key in an invitation\'s mail is looked up through an index, and rows without one are not in it', () => {
  const [spec, ...more] = ALL_INDEXES.map(toSpec).filter(({ collection, key }) => collection === 'teamInvitations' && Object.keys(key)[0] === 'mailKeys.hash')
  assert.deepEqual([spec?.key, spec?.options.sparse, more.length], [{ 'mailKeys.hash': 1 }, true, 0])
  assert.match(readFileSync(join(root, 'web/app/server/teams/teams-core.mjs'), 'utf8'), /findOne\(\{ 'mailKeys\.hash': hashOf\(key\) \}\)/, 'what asks by it')
})
