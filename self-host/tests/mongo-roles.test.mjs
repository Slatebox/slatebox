// The application's MongoDB account can do what Meteor's change streams ask
// for, and nothing more: one role on admin holding the cluster action
// getDefaultRWConcern. Without it every change-stream observer logs "not
// authorized ... getDefaultRWConcern" and reads with no causal session and no
// cut-off. Both setups
// (the one-container image's mongo-init.mjs and the compose kit's
// mongo-init.js) create the role and grant it at every start, so an existing
// installation gets it on upgrade.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { CHANGE_STREAM_PRIVILEGES, CHANGE_STREAM_ROLE, ensureAccounts } from '../rootfs/opt/slatebox/lib/mongo-accounts.mjs'

const EXPECTED_PRIVILEGES = [{ resource: { cluster: true }, actions: ['getDefaultRWConcern'] }]
const GRANT = [{ role: 'slateboxChangeStreams', db: 'admin' }]

// A stand-in database: users and roles in memory, every command recorded.
function fakeServer({ users = {}, roles = {} } = {}) {
  const log = []
  const database = name => ({
    async command(cmd) {
      log.push({ db: name, ...structuredClone(cmd) })
      const key = n => `${name}.${n}`
      if ('usersInfo' in cmd) return { users: users[key(cmd.usersInfo)] ? [users[key(cmd.usersInfo)]] : [] }
      if ('rolesInfo' in cmd) return { roles: roles[key(cmd.rolesInfo)] ? [roles[key(cmd.rolesInfo)]] : [] }
      if ('createUser' in cmd) { users[key(cmd.createUser)] = { roles: cmd.roles }; return { ok: 1 } }
      if ('createRole' in cmd) { roles[key(cmd.createRole)] = { privileges: cmd.privileges }; return { ok: 1 } }
      if ('updateRole' in cmd) { roles[key(cmd.updateRole)] = { privileges: cmd.privileges }; return { ok: 1 } }
      if ('grantRolesToUser' in cmd) {
        const user = users[key(cmd.grantRolesToUser)]
        for (const r of cmd.roles) if (!user.roles.some(h => h.role === r.role && h.db === r.db)) user.roles.push(r)
        return { ok: 1 }
      }
      throw new Error(`unexpected command ${JSON.stringify(cmd)}`)
    },
  })
  return { log, users, roles, admin: database('admin'), app: database('slatebox') }
}

const secrets = { mongoAppPassword: 'app-secret', mongoRelayPassword: 'relay-secret' }

test('the role holds getDefaultRWConcern on the cluster and nothing else', () => {
  assert.equal(CHANGE_STREAM_ROLE, 'slateboxChangeStreams')
  assert.deepEqual(JSON.parse(JSON.stringify(CHANGE_STREAM_PRIVILEGES)), EXPECTED_PRIVILEGES)
})

test('image, new installation: the app user gets readWrite, local read and the change-stream role', async () => {
  const s = fakeServer()
  await ensureAccounts({ admin: s.admin, app: s.app, database: 'slatebox', secrets })
  assert.deepEqual(s.roles['admin.slateboxChangeStreams'].privileges, EXPECTED_PRIVILEGES)
  assert.deepEqual(s.users['slatebox.app'].roles, [{ role: 'readWrite', db: 'slatebox' }, { role: 'read', db: 'local' }, ...GRANT])
  // The relay stays on its one-collection role.
  assert.deepEqual(s.users['slatebox.relay'].roles, ['slateboxRelay'])
})

test('image, existing installation (made before the role): the next start creates and grants it', async () => {
  const s = fakeServer({
    users: {
      'slatebox.app': { roles: [{ role: 'readWrite', db: 'slatebox' }, { role: 'read', db: 'local' }] },
      'slatebox.relay': { roles: ['slateboxRelay'] },
    },
    roles: { 'slatebox.slateboxRelay': { privileges: [] } },
  })
  await ensureAccounts({ admin: s.admin, app: s.app, database: 'slatebox', secrets })
  assert.deepEqual(s.roles['admin.slateboxChangeStreams'].privileges, EXPECTED_PRIVILEGES)
  assert.deepEqual(s.users['slatebox.app'].roles.at(-1), GRANT[0])
  // No password is reset on an existing account.
  assert.ok(!s.log.some(c => 'createUser' in c || 'updateUser' in c))
})

test('image: a role widened by hand is reset to the one privilege at the next start', async () => {
  const s = fakeServer({ roles: { 'admin.slateboxChangeStreams': { privileges: [{ resource: { cluster: true }, actions: ['shutdown'] }] } } })
  await ensureAccounts({ admin: s.admin, app: s.app, database: 'slatebox', secrets })
  assert.deepEqual(s.roles['admin.slateboxChangeStreams'].privileges, EXPECTED_PRIVILEGES)
})

// The compose kit's script runs in mongosh; here it runs against a stand-in of mongosh's db helpers.
function runComposeInit({ users = {}, roles = {} } = {}) {
  const calls = []
  const database = name => ({
    auth: () => ({ ok: 1 }),
    runCommand(cmd) {
      if ('replSetGetStatus' in cmd) return { ok: 1 }
      if ('hello' in cmd) return { isWritablePrimary: true }
      throw new Error(`unexpected runCommand ${JSON.stringify(cmd)}`)
    },
    getUser: u => users[`${name}.${u}`] || null,
    getRole: r => roles[`${name}.${r}`] || null,
    createUser(spec) { calls.push(['createUser', name, spec.user]); users[`${name}.${spec.user}`] = { roles: [...spec.roles] } },
    createRole(spec) { calls.push(['createRole', name, spec.role]); roles[`${name}.${spec.role}`] = { privileges: spec.privileges } },
    updateRole(role, spec) { calls.push(['updateRole', name, role]); roles[`${name}.${role}`] = { privileges: spec.privileges } },
    grantRolesToUser(user, granted) {
      calls.push(['grantRolesToUser', name, user])
      const u = users[`${name}.${user}`]
      for (const r of granted) if (!u.roles.some(h => h.role === r.role && h.db === r.db)) u.roles.push(r)
    },
  })
  const dbs = {}
  const db = { getSiblingDB: n => (dbs[n] ||= database(n)) }
  const source = readFileSync(new URL('../mongo-init.js', import.meta.url), 'utf8')
  vm.runInNewContext(source, {
    db, sleep: () => {}, print: () => {},
    process: { env: { MONGO_ROOT_PASSWORD: 'root', APP_PASSWORD: 'app', RELAY_PASSWORD: 'relay' } },
  })
  return { calls, users, roles }
}

const plain = value => JSON.parse(JSON.stringify(value))

test('compose kit, new installation: the app user gets the change-stream role', () => {
  const { users, roles } = runComposeInit()
  assert.deepEqual(plain(roles['admin.slateboxChangeStreams'].privileges), EXPECTED_PRIVILEGES)
  assert.deepEqual(plain(users['slatebox.app'].roles), [{ role: 'readWrite', db: 'slatebox' }, { role: 'read', db: 'local' }, ...GRANT])
  assert.deepEqual(plain(users['slatebox.relay'].roles), ['slateboxRelay'])
})

test('compose kit, existing installation: the next ./run up creates and grants the role without touching passwords', () => {
  const { calls, users, roles } = runComposeInit({
    users: {
      'slatebox.app': { roles: [{ role: 'readWrite', db: 'slatebox' }, { role: 'read', db: 'local' }] },
      'slatebox.relay': { roles: ['slateboxRelay'] },
    },
    roles: { 'slatebox.slateboxRelay': { privileges: [] } },
  })
  assert.deepEqual(plain(roles['admin.slateboxChangeStreams'].privileges), EXPECTED_PRIVILEGES)
  assert.deepEqual(plain(users['slatebox.app'].roles.at(-1)), GRANT[0])
  assert.ok(!calls.some(([c]) => c === 'createUser'))
})

test('compose kit: a role widened by hand is reset to the one privilege', () => {
  const { roles } = runComposeInit({ roles: { 'admin.slateboxChangeStreams': { privileges: [{ resource: { cluster: true }, actions: ['shutdown'] }] } } })
  assert.deepEqual(plain(roles['admin.slateboxChangeStreams'].privileges), EXPECTED_PRIVILEGES)
})
