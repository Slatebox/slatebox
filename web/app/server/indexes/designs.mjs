// Designs being made in steps (server/design/run-store.mjs): a run goes by itself after half an hour, and a person's own
// are found by who asked, newest first.
export default [
  ['designRuns', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['designRuns', { userId: 1, createdAt: -1 }],
]
