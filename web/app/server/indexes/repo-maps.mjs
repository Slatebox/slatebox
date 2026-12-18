// Maps of public GitHub repositories (server/repo-map/core.mjs): a map nobody opens goes by itself, and all of a
// repository's are found by its key.
export default [
  ['repoMaps', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['repoMaps', { key: 1 }, { sparse: true }],
]
