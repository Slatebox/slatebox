// The same check, tried by its author: the chips lie on the stored slate where they left them, and every board counts as answered
// there. For a learner that says nothing: every test of check-step-notes.test.mjs holds as it is.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/check-step-tried.test.mjs
globalThis.chipsLieIn = 'yes'
await import('./check-step-notes.test.mjs')
