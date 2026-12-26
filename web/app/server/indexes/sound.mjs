// The sound of a slate's presentation (server/sound): a piece of music is found by its slate and by the account it goes with, its
// parts by the piece and the slate. Whose use of a day it was goes by itself.
export default [
  // what a person's last slates played, so that the next one plays something else
  ['slateSounds', { updatedBy: 1, updatedAt: -1 }, {}],
  ['slateSoundTracks', { slateId: 1 }, {}],
  ['slateSoundTracks', { userId: 1 }, {}],
  ['slateSoundParts', { trackId: 1 }, {}],
  ['slateSoundParts', { slateId: 1 }, {}],
  ['slateSoundUses', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
]
