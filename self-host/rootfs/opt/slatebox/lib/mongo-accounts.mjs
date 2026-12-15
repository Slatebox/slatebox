// The bundled MongoDB's accounts, run by mongo-init.mjs at every start. `admin`
// and `app` are the admin and application databases of a client signed in as
// root; only their command() is used, so a test can pass stand-ins.

// Meteor's change-stream observers ask for the cluster's default read concern
// (getDefaultRWConcern on admin) before each initial read. Without it every
// observer logs "not authorized ... getDefaultRWConcern" (dozens of lines per
// page) and falls back to a read with no causal session and no cut-off, so it
// replays change events the read already covers. This role holds that one
// cluster action and nothing else.
export const CHANGE_STREAM_ROLE = 'slateboxChangeStreams'
export const CHANGE_STREAM_PRIVILEGES = Object.freeze([
  Object.freeze({ resource: Object.freeze({ cluster: true }), actions: Object.freeze(['getDefaultRWConcern']) }),
])

export async function ensureAccounts({ admin, app, database, secrets }) {
  // Created, or reset to exactly this privilege, at every start.
  const privileges = CHANGE_STREAM_PRIVILEGES.map(p => ({ resource: { ...p.resource }, actions: [...p.actions] }))
  if (!(await admin.command({ rolesInfo: CHANGE_STREAM_ROLE })).roles.length) {
    await admin.command({ createRole: CHANGE_STREAM_ROLE, privileges, roles: [] })
  } else {
    await admin.command({ updateRole: CHANGE_STREAM_ROLE, privileges, roles: [] })
  }

  const hasUser = async name => (await app.command({ usersInfo: name })).users.length > 0
  if (!await hasUser('app')) {
    await app.command({
      createUser: 'app', pwd: secrets.mongoAppPassword,
      roles: [{ role: 'readWrite', db: database }, { role: 'read', db: 'local' }],
    })
  }
  // Granted at every start (a no-op once held), so installations made before
  // the role existed get it on upgrade.
  await app.command({ grantRolesToUser: 'app', roles: [{ role: CHANGE_STREAM_ROLE, db: 'admin' }] })

  // The relay only ever looks up an organisation's key.
  if (!(await app.command({ rolesInfo: 'slateboxRelay' })).roles.length) {
    await app.command({
      createRole: 'slateboxRelay',
      privileges: [{ resource: { db: database, collection: 'organizations' }, actions: ['find', 'update'] }],
      roles: [],
    })
  }
  if (!await hasUser('relay')) {
    await app.command({ createUser: 'relay', pwd: secrets.mongoRelayPassword, roles: ['slateboxRelay'] })
  }
}
