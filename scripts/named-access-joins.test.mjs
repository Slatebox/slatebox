// Every place in the server code that can make a membership active, found by reading the code: just before it, the names the
// person had in that team before must end (sharing/named-access.mjs membershipStarting). A new way of joining fails here
// until it calls the step, or is listed below with why it need not.
// Run: node --import ./scripts/one-engine.mjs --test scripts/named-access-joins.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'

const root = new URL('../', import.meta.url)
const { parse } = createRequire(new URL('../web/app/package.json', import.meta.url))('@babel/parser')

// `file › function what` → why nothing needs to end there. Any other write must have the step before it, in the same function.
const EXEMPT = {
  // these make the update, or do the write, for a caller; each caller is found on its own
  'teams/memberships.mjs › joinUpdate membershipEntry': 'makes the update',
  'teams/memberships.mjs › joinUpdate $set teams': 'makes the update',
  'teams/memberships.mjs › joinUpdate $push teams': 'makes the update',
  'teams/memberships.mjs › switchUpdate $set orgId': 'which of their teams is current: an active member already',
  'sso/accounts.mjs › joinTeamUpdate $set orgId': 'makes the update',
  'scim/meteor.js › attachUser $set orgId': 'does the write; scim/service.mjs calls it',
  // the step is before it, in what it hands takeSeat to run first (team-move.test.mjs: 'joining a team by an invitation ...')
  'team-export/import-core.mjs › last $set orgId': 'takeSeat ran the step',
  // a team made a moment ago: nobody was ever named in it
  'methods/organizations.js › createTeamFor joinUpdate': 'a new team',
  'team-export/import-core.mjs › confirmTaken $set orgId': 'the moved team, live from now, and the people its file made a moment ago',
  // an account made a moment ago: nobody named it yet
  'common/accounts.js › createTrustedUser createUserAsync': 'a new account',
  'self-host-setup/meteor.js › setupRoute createUserAsync': 'a new account',
  'lti/meteor.js › makeAccount membershipEntry': 'a new account',
  'lti/meteor.js › makeAccount insertUserDoc': 'a new account',
  'sso/index.js › managedAccountFor insertUserDoc': 'a new account',
  'sso/index.js › teamAccountFor insertUserDoc': 'a new account',
  // the company turned them off and on again: their names waited for exactly this
  'scim/meteor.js › enableMembership membershipDisabledUpdate': 'turned on again',
  // a flag on a membership just turned off: whose names on students' slates stay theirs while they are on the roster
  'roster/service.mjs › leaveTeam $set teams.$.keptNames': 'marks a team they are leaving',
  'roster/service.mjs › endKeptShares $set teams.$.keptNames': 'marks a team they have left',
  // not a person: the sign-on claim of a team that has proved its domain
  'sso/index.js › claim $set orgId': 'a domain claim row (ssoDomainClaims), not a person',
}
// `orgId` set on these is not a person's team
// rows that are not people: slates (and slates in the trash), tokens, grants, projects, classes, ...
const OTHER_ROWS = /(slates?|slateTrash|tokens?|grants|projects?|projectAccess|classes|imports|settings|db\[name\])(\.rawCollection\(\))?\.\w+$/i
const JOINS = new Set(['joinUpdate', 'joinTeamUpdate', 'membershipEntry', 'attachUser', 'insertUserDoc', 'createUserAsync'])
const STEPS = new Set(['membershipStarting', 'joining'])

// Each of them also goes through the one write that holds only while the team stands (teams/deleting-mark.mjs whileItStands),
// in the same function; what needs none, and why:
const GUARDS = new Set(['whileItStands', 'intoTeam', 'writeMembership', 'madeInTeam'])
const UNGUARDED = {
  'teams/memberships.mjs › joinUpdate membershipEntry': 'makes the update',
  'teams/memberships.mjs › joinUpdate $set teams': 'makes the update',
  'teams/memberships.mjs › joinUpdate $push teams': 'makes the update',
  'teams/memberships.mjs › switchUpdate $set orgId': 'which of their teams is current: an active member already',
  'sso/accounts.mjs › joinTeamUpdate $set orgId': 'makes the update',
  'scim/service.mjs › createUser attachUser': 'scim/meteor.js attachUser does the write',
  'methods/organizations.js › createTeamFor joinUpdate': 'a new team',
  'common/accounts.js › createTrustedUser createUserAsync': 'each caller that names a team is found on its own',
  'self-host-setup/meteor.js › setupRoute createUserAsync': 'a new team',
  'roster/service.mjs › leaveTeam $set teams.$.keptNames': 'marks a team they are leaving',
  'roster/service.mjs › endKeptShares $set teams.$.keptNames': 'marks a team they have left',
  'sso/index.js › claim $set orgId': 'a domain claim row (ssoDomainClaims), not a person',
}

const nameOf = (node) => node?.name ?? node?.value ?? node?.property?.name
const isFunction = (node) => /Function|ObjectMethod|ClassMethod/.test(node.type)

/** The writes in one file: [{ what, where, line, stepped }]. */
function joinsIn(source) {
  const text = (node) => (node ? source.slice(node.start, node.end) : '')
  const found = []
  const steps = []
  const guards = new Set()
  const walk = (node, up) => {
    const calls = up.filter((one) => one.type === 'CallExpression')
    // the functions around, innermost first, that have a name of their own, of a property or of a variable
    const around = up.flatMap((one, i) => (isFunction(one) ? [{ node: one, name: nameOf(one.id) ?? nameOf(one.key) ?? (/ObjectProperty|VariableDeclarator/.test(up[i - 1]?.type) ? nameOf(up[i - 1].key ?? up[i - 1].id) : null) }] : [])).reverse()
    const say = (what) => found.push({ what, node, around, line: node.loc.start.line })
    if (node.type === 'CallExpression') {
      const called = node.callee.name ?? node.callee.property?.name
      if (STEPS.has(called)) steps.push({ at: node.start, inside: around[0]?.node })
      if (GUARDS.has(called)) guards.add(around.find((one) => one.name)?.name)
      if (JOINS.has(called)) say(called)
      if (called === 'createTrustedUser' && /orgId/.test(text(node.arguments[1]))) found.push({ what: called, node, around, line: node.loc.start.line, made: true })
      if (called === 'membershipDisabledUpdate' && text(node.arguments[2]) !== 'true') say(called)
    }
    if (node.type === 'ObjectProperty' && ['$set', '$setOnInsert', '$push', '$addToSet'].includes(nameOf(node.key)) && node.value.type === 'ObjectExpression') {
      for (const property of node.value.properties) {
        const field = property.type === 'ObjectProperty' ? String(nameOf(property.key)) : ''
        const person = !calls.length || !OTHER_ROWS.test(text(calls.at(-1).callee).replace(/\s+/g, ''))
        if (person && (/^teams(\.|$)/.test(field) || (field === 'orgId' && nameOf(node.key).startsWith('$set')))) say(`${nameOf(node.key)} ${field}`)
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'loc') continue
      for (const child of Array.isArray(value) ? value : [value]) if (child && typeof child.type === 'string') walk(child, [...up, node])
    }
  }
  walk(parse(source, { sourceType: 'module', plugins: ['jsx'] }).program, [])
  return found.map(({ what, node, around, line, made = false }) => ({
    what, line, made, guarded: guards.has(around.find((one) => one.name)?.name), where: around.find((one) => one.name)?.name ?? '(file)',
    stepped: steps.some((step) => step.at < node.start && step.inside === around[0]?.node),
  }))
}

const serverFiles = () => execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'web/app/server', 'web/app/imports/api', 'enterprise'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter((file) => /\.(js|mjs|jsx)$/.test(file) && !/\.test\.|\/tests?\/|\/migrations\//.test(file))

test('every way of joining a team is written only while the team stands', () => {
  const missing = []
  const met = new Set()
  let guarded = 0
  for (const file of serverFiles()) {
    const source = readFileSync(new URL(file, root), 'utf8')
    if (!/orgId|teams|createUserAsync|insertUserDoc/.test(source)) continue
    for (const one of joinsIn(source)) {
      const id = `${file.replace('web/app/server/', '')} › ${one.where} ${one.what}`
      if (one.guarded) guarded += 1
      else if (UNGUARDED[id]) met.add(id)
      else missing.push(`${id} (line ${one.line})`)
    }
  }
  assert.deepEqual(missing, [], 'write these through teams/store.js intoTeam (madeInTeam for a new account), or list them here with why not')
  assert.deepEqual(Object.keys(UNGUARDED).filter((id) => !met.has(id)), [], 'listed here, and no longer in the code')
  assert.ok(guarded >= 12, `only ${guarded} joins through it`)
  assert.deepEqual(joinsIn('async function add(id) { await users.updateOne({ _id: id }, { $set: { orgId } }) }').map((one) => one.guarded), [false])
})

test('every way of joining a team ends the person\'s old names there first', () => {
  const files = serverFiles()
  assert.ok(files.length > 500, 'the server code was read')
  const missing = []
  const met = new Set()
  let stepped = 0
  for (const file of files) {
    const source = readFileSync(new URL(file, root), 'utf8')
    if (!/orgId|teams|createUserAsync|insertUserDoc/.test(source)) continue
    for (const one of joinsIn(source).filter(({ made }) => !made)) {
      const id = `${file.replace('web/app/server/', '')} › ${one.where} ${one.what}`
      if (one.stepped) stepped += 1
      else if (EXEMPT[id]) met.add(id)
      else missing.push(`${id} (line ${one.line})`)
    }
  }
  assert.deepEqual(missing, [], 'call membershipStarting before these (sharing/named-access.mjs), or list them here with why not')
  assert.deepEqual(Object.keys(EXEMPT).filter((id) => !met.has(id)), [], 'listed here, and no longer in the code')
  assert.ok(stepped >= 7, `only ${stepped} joins with the step`)
})

test('the reader finds a join that forgot the step, however it is written', () => {
  const forgot = {
    'an update made by joinUpdate': 'async function add(user) { const u = joinUpdate(user, { orgId }); await users.updateOne(u.selector, u.modifier) }',
    'the team set straight on the account': 'const add = async (id) => { await Meteor.users.updateAsync(id, { $set: { orgId } }) }',
    'an entry pushed': 'const io = { add: async (id) => db.users.updateOne({ _id: id }, { $push: { teams: entry } }) }',
    'a membership turned on': 'async function on(user) { return membershipDisabledUpdate(user, orgId, false) }',
    'the step after it': 'async function add(id) { await people.updateOne({ _id: id }, { $set: { orgId } }); await io.membershipStarting(id, orgId) }',
    'the step in another function': 'async function a() { await io.membershipStarting(id, orgId) }\nasync function b(id) { await users.updateOne({ _id: id }, { $set: { orgId } }) }',
  }
  for (const [how, source] of Object.entries(forgot)) assert.deepEqual(joinsIn(source).map((one) => one.stepped), [false], how)
  assert.deepEqual(joinsIn('async function add(id) { await io.membershipStarting(id, orgId); await users.updateOne({ _id: id }, { $set: { orgId } }) }').map((one) => one.stepped), [true])
  assert.deepEqual(joinsIn('async function off(user) { return membershipDisabledUpdate(user, orgId, true) }\nasync function s() { await Slates.updateAsync(id, { $set: { orgId } }) }'), [])
})
