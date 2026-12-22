// What the Share window shows for a slate's own link (components/slate/SlateSharing.jsx): its row, and the role it gives.
// The row is the slate's canonical one (_id = the slate's id), else a general row (no name) of the slate's visibility.
// No row: "can view", what the server gives everyone on a public slate without one (server/methods/slate-role.mjs).
// A protected link keeps its role under guard.role (server/link-protection).
//   rows        the slate's access rows the window has (every open row of a slate the person manages)
//   slateId     the slate's id
//   visibility  'public' | 'unlisted' | 'private', as the window reads it
// The slate's visibility, as the server opens it (server/methods/slate-role.mjs slateVisibility): a slate marked neither
// public nor unlisted is private.
export const shownVisibility = (slate) => (slate?.options?.isPublic ? 'public' : slate?.options?.isUnlisted ? 'unlisted' : 'private')

export function sharedLink({ rows, slateId, visibility }) {
  const own = (rows || []).filter((row) => row.slateId === slateId)
  const link = own.find((row) => row._id === slateId) ||
    own.find((row) => !row.userId && row.accessKey && row.type === visibility && ['unlisted', 'public'].includes(row.type))
  return { link: link || null, permission: link?.guard?.role || link?.slateAccessPermissionId || 'READ' }
}
