// Designs being made in steps (server/design/run-store.mjs): a run goes by itself after half an hour, and a person's own
// are found by who asked, newest first; a board's, when its slate is deleted for good. What a page was made of
// (server/design/ready/records.mjs) is found by its slate and its page (_id), and goes with the slate or the account.
export default [
  ['designRuns', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['designRuns', { userId: 1, createdAt: -1 }],
  ['designRuns', { boardId: 1 }],
  ['designPages', { boardId: 1 }],
  ['designPages', { userId: 1 }],
]
