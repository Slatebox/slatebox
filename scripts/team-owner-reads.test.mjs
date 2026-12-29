// A team owner's or admin's right has one rule: server/common/team-person.js ownsTeam / managesTeam. This scan fails on a new direct read of user.isOrgOwner in server code. Each read
// kept below says why it is not a right: the rule itself, data written or copied as it is, a list shown, or a check
// that only refuses more (an owner kept out of SCIM changes, the move of a team that also needs the gated check).
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const roots = ['web/app/server', 'enterprise/server']

const KEPT = {
  'web/app/server/common/team-person.js': [3, 'the rule itself (teamPerson, gated by the roster)'],
  'web/app/server/teams/memberships.mjs': [11, 'the membership data: what the flag says, never a right'],
  'web/app/server/teams/unused-account.mjs': [1, "an owner's account is never one nobody used: a removal deletes less"],
  'web/app/server/team-guard.mjs': [2, 'reads teamPerson, already gated: refuses changes to an owner'],
  'web/app/server/migrations/team-memberships-001.mjs': [2, 'copies the flag into memberships'],
  'web/app/server/teams/invited-rows.mjs': [1, 'a row of the team page: says who owns the team, for the page to show'],
  'web/app/server/instance/account-summary.mjs': [1, "shows an account's team to this server's administrator"],
  'web/app/server/scim/deprovision.mjs': [1, 'keeps an owner out of SCIM removal: refuses more'],
  'web/app/server/scim/service.mjs': [4, 'keeps an owner out of SCIM changes: refuses more'],
  'web/app/server/scim/meteor.js': [3, 'orders and labels the people list'],
  'web/app/server/sso/index.js': [3, "lists a team's admins, then drops anyone off a roster who holds it"],
  'web/app/server/sso/admin.mjs': [2, 'labels and picks from that list'],
  'web/app/server/team-export/export-core.mjs': [1, 'writes the flag into an export'],
  'web/app/server/team-export/seats.mjs': [1, 'picks the placeholder an import made for the owner'],
  'web/app/server/team-export/transfer.mjs': [1, 'needs the gated admin check too: refuses more'],
}

function files(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...files(path))
    else if (/\.(m?js|jsx|ts)$/.test(name) && !/\.test\./.test(name)) out.push(path)
  }
  return out
}

const reads = (source) => (source.match(/\.isOrgOwner\b/g) || []).length

test('no server code reads the team owner flag for a right: every door asks ownsTeam or managesTeam', () => {
  const found = {}
  for (const dir of roots) for (const path of files(join(root, dir))) {
    const n = reads(readFileSync(path, 'utf8'))
    if (n) found[relative(root, path)] = n
  }
  const extra = Object.entries(found).filter(([path, n]) => n > (KEPT[path]?.[0] || 0))
  assert.deepEqual(extra, [], `read user.isOrgOwner directly (use ownsTeam or managesTeam from server/common/team-person.js): ${extra.map(([p, n]) => `${p} (${n})`).join(', ')}`)
})

test('the scan finds a direct read', () => {
  assert.equal(reads('if (user.isOrgOwner === true) allow()'), 1)
  assert.equal(reads('const ok = member?.isOrgOwner'), 1)
  assert.equal(reads('{ projection: { isOrgOwner: 1 } }'), 0)
})

test('these doors ask the rule', () => {
  const at = (path) => readFileSync(join(root, path), 'utf8')
  for (const path of ['enterprise/server/live/transcripts.mjs', 'enterprise/server/live/team-settings.mjs', 'enterprise/server/live/meteor.js', 'web/app/server/join-requests/meteor.js', 'web/app/server/business-billing.mjs', 'web/app/server/methods/organizations.js', 'web/app/server/shapes/meteor.js', 'web/app/server/growth/meteor.js']) {
    assert.equal(reads(at(path)), 0, path)
  }
})
