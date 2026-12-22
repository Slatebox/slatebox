// Called only after the Cloud and instance-admin guards on admin.growth.
// The importer binds the snapshot to both the admin account and verified address.
// No client-selected user, report, time range, or collection name.
export async function ownerVisibility(userId, users, reports) {
  if (!userId || typeof userId !== 'string') return null
  const account = await users.findOne(
    { _id: userId, isDisabled: { $ne: true }, isAnonymous: { $ne: true }, 'classroom.student': { $ne: true } },
    { projection: { emails: 1 } },
  )
  const verified = (account?.emails || []).filter(e => e?.verified === true && typeof e.address === 'string')
    .map(e => e.address.trim().toLowerCase()).filter(Boolean)
  if (!verified.length) return null
  const item = await reports.findOne(
    { _id: 'daily', ownerId: userId, ownerAddress: { $in: verified }, 'snapshot.version': 1 },
    { projection: { _id: 0, snapshot: 1 } },
  )
  return item?.snapshot ?? null
}
