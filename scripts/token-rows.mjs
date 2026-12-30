// The stored rows of the tokens a test calls with: every call reads its token again (web/app/server/teams/own-team.mjs), so a
// token without one is nobody's. Each is made in the team its person has open now, as a new one is.
export async function keepTokens(db, ...principals) {
  for (const { tokenId: _id, userId, tokenName: name = 'App', scopes = [], teamId } of principals) {
    const person = await db.users.findOne({ _id: userId })
    const row = { _id, tokenHash: _id, userId, name, scopes: [...scopes], orgId: teamId === undefined ? person?.orgId ?? null : teamId, revokedAt: null, createdAt: 1 }
    await db.slateApiTokens.replaceOne({ _id }, row, { upsert: true })
  }
}
