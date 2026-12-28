// Shared links (server/shared-links/core.mjs): one link that is on per slate, a slate's and an account's links, the ones
// off or ended long ago (the daily sweep), and a link's versions.
export const SHARED_LINK_INDEXES = Object.freeze([
  ['sharedLinks', { slateId: 1 }, { unique: true, partialFilterExpression: { on: true }, name: 'one_on_per_slate' }],
  ['sharedLinks', { slateId: 1, on: 1 }],
  ['sharedLinks', { 'madeBy.userId': 1 }, { sparse: true }],
  ['sharedLinks', { ownerId: 1 }, { sparse: true }],
  ['sharedLinks', { offAt: 1 }, { sparse: true }],
  ['sharedLinks', { endsAt: 1 }, { sparse: true }],
  ['sharedLinkVersions', { linkId: 1 }],
  ['sharedLinkVersions', { slateId: 1 }],
  ['sharedLinkVersions', { madeAt: 1 }],
])
export default SHARED_LINK_INDEXES
