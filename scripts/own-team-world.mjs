// The world of the own-team tests: dee is in A and B, and made a token in A, one in B and one in no team (web/app/server/teams/own-team.mjs).
export function ownTeamWorld({ meteor, principalFromToken, scopes }) {
  const { db } = meteor
  const note = (text) => ({ options: { id: 'n1', text, xPos: 100, yPos: 100, width: 100, height: 50 } })
  const slate = (name, userId, more = {}, options = {}) => ({ _id: `_${name}`, shareId: name, userId, revision: 1, sharingRevision: 1, created: 1, lastSaved: 1, options: { name: `Plan ${name}`, isPrivate: true, ...options }, nodes: [note(`Words of ${name}`)], ...more })
  const TOKENS = { A: 'tokA', B: 'tokB', none: 'tokNone' }
  const token = (made = 'A', more = {}) => principalFromToken({ token: { _id: TOKENS[made], userId: 'dee', name: 'App', scopes: [...scopes], orgId: made === 'none' ? null : made }, ...more })

  async function world({ open = 'A', teams = ['A', 'B'] } = {}) {
    meteor.resetDb()
    const member = (orgId) => ({ orgId, owner: false, via: 'invite' })
    await db.organizations.insertMany(['A', 'B', 'C'].map((_id) => ({ _id, name: `Team ${_id}` })))
    const person = (_id, orgId, all) => ({ _id, ...(orgId && { orgId }), teams: all.map(member), isAnonymous: false, profile: { firstName: _id }, emails: [{ address: `${_id}@x.example`, verified: true }] })
    await db.users.insertMany([person('dee', open, teams), person('bo', 'B', ['B']), person('cy', 'C', ['C'])])
    await db.slateApiTokens.insertMany(Object.entries(TOKENS).map(([made, _id]) => ({ _id, tokenHash: _id, userId: 'dee', name: 'App', scopes: [...scopes], orgId: made === 'none' ? null : made, revokedAt: null, createdAt: 1 })))
    await db.projects.insertMany([
      { _id: 'driveA', rootId: 'driveA', parentId: null, ownerId: 'dee', orgId: 'A', name: 'Drive A', depth: 0 }, { _id: 'driveB', rootId: 'driveB', parentId: null, ownerId: 'dee', orgId: 'B', name: 'Drive B', depth: 0 },
      { _id: 'folderB', rootId: 'driveB', parentId: 'driveB', ownerId: 'dee', orgId: 'B', name: 'Folder B', depth: 1 }, { _id: 'driveBo', rootId: 'driveBo', parentId: null, ownerId: 'bo', orgId: 'B', name: 'Drive of Bo', depth: 0 },
      { _id: 'driveOwn', rootId: 'driveOwn', parentId: null, ownerId: 'dee', orgId: null, name: 'Own drive', depth: 0 },
    ])
    await db.slates.insertMany([
      slate('inA', 'dee', { orgId: 'A' }), slate('inB', 'dee', { orgId: 'B' }), slate('own', 'dee'), slate('named', 'bo', { orgId: 'B' }), slate('strange', 'bo', { orgId: 'B' }),
      slate('openB', 'dee', { orgId: 'B' }, { isPrivate: false, isPublic: true }), slate('openBo', 'bo', { orgId: 'B' }, { isPrivate: false, isPublic: true }), slate('openC', 'cy', { orgId: 'C' }, { isPrivate: false, isPublic: true }),
      // its own team is one, its project's the other
      slate('ofAinB', 'dee', { orgId: 'A', projectId: 'driveB' }), slate('ofBinA', 'dee', { orgId: 'B', projectId: 'driveA' }), slate('inFolder', 'dee', { projectId: 'folderB' }),
    ])
    await db.slateAccess.insertMany([
      { _id: 'g1', slateId: '_named', type: 'private', userId: 'dee', orgId: 'B', slateAccessPermissionId: 'EDIT', accessKey: 'k1' },
      { _id: 'g2', slateId: '_openB', type: 'public', userId: null, slateAccessPermissionId: 'EDIT', accessKey: 'openB' },
      { _id: 'g3', slateId: '_openBo', type: 'public', userId: null, slateAccessPermissionId: 'EDIT', accessKey: 'openBo' },
    ])
  }
  return { slate, token, world, TOKENS }
}
